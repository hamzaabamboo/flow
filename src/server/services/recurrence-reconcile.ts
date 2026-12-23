import { and, eq } from 'drizzle-orm';
import {
  boards,
  columns,
  taskCompletions,
  taskRecurrenceExceptions,
  tasks
} from '../../../drizzle/schema';
import type { Database } from '../db';
import { createJstDate } from '../../shared/utils/timezone';
import {
  buildExceptionsMap,
  isSeriesEndedBy,
  resolveRecurringInstances,
  type RecurrenceExceptionRecord
} from '../utils/recurring';
import { getTodayJstDateString, normalizeRecurringEndDate } from '../utils/task-dates';
import { getTaskCompletionState } from '../utils/taskCompletion';

export interface ReconcileOptions {
  mode?: 'dry_run' | 'apply';
  space?: string;
  staleDays?: number;
  maxOverduePerTask?: number;
  findingIds?: string[];
}

interface ReconcileFinding {
  id: string;
  kind:
    | 'completed_master_active_series'
    | 'stale_master_anchor'
    | 'duplicate_completions'
    | 'overdue_pileup';
  taskId: string;
  title: string;
  severity: 'high' | 'medium' | 'low';
  summary: string;
  proposedAction: string;
  safeToAutoApply: boolean;
}

export async function reconcileRecurringTasks(
  db: Database,
  userId: string,
  options: ReconcileOptions
) {
  const mode = options.mode ?? 'dry_run';
  const staleDays = options.staleDays ?? 30;
  const maxOverduePerTask = options.maxOverduePerTask ?? 3;
  const now = new Date();
  const todayJst = getTodayJstDateString();
  const [ty, tm, td] = todayJst.split('-').map(Number);
  const todayStartJst = createJstDate(ty, tm, td, 0, 0, 0);
  const lookbackStart = new Date(todayStartJst.getTime() - 30 * 24 * 60 * 60 * 1000);

  const conditions = [eq(tasks.userId, userId)];
  if (options.space && options.space !== 'all') {
    conditions.push(eq(boards.space, options.space as 'work' | 'personal'));
  }

  const allTasks = await db
    .select({
      id: tasks.id,
      title: tasks.title,
      description: tasks.description,
      dueDate: tasks.dueDate,
      priority: tasks.priority,
      columnId: tasks.columnId,
      labels: tasks.labels,
      recurringPattern: tasks.recurringPattern,
      recurringEndDate: tasks.recurringEndDate,
      parentTaskId: tasks.parentTaskId,
      metadata: tasks.metadata,
      createdAt: tasks.createdAt,
      updatedAt: tasks.updatedAt,
      columnName: columns.name,
      boardName: boards.name,
      boardId: boards.id,
      space: boards.space
    })
    .from(tasks)
    .leftJoin(columns, eq(tasks.columnId, columns.id))
    .leftJoin(boards, eq(columns.boardId, boards.id))
    .where(and(...conditions));

  const recurringTasks = allTasks.filter((item) => Boolean(item.recurringPattern));
  const completions = await db
    .select()
    .from(taskCompletions)
    .where(eq(taskCompletions.userId, userId));
  const exceptions = await db
    .select()
    .from(taskRecurrenceExceptions)
    .where(eq(taskRecurrenceExceptions.userId, userId));

  const completionMap = new Map<string, Set<string>>();
  const completionCounts = new Map<string, number>();
  for (const comp of completions) {
    if (!completionMap.has(comp.taskId)) completionMap.set(comp.taskId, new Set());
    completionMap.get(comp.taskId)!.add(comp.completedDate);
    const dupKey = `${comp.taskId}|${comp.completedDate}`;
    completionCounts.set(dupKey, (completionCounts.get(dupKey) ?? 0) + 1);
  }

  const exceptionsMap = buildExceptionsMap(
    exceptions.map(
      (exc): RecurrenceExceptionRecord => ({
        taskId: exc.taskId,
        instanceDate: exc.instanceDate,
        kind: exc.kind,
        movedTo: exc.movedTo,
        titleOverride: exc.titleOverride,
        descriptionOverride: exc.descriptionOverride,
        linkOverride: exc.linkOverride,
        note: exc.note
      })
    )
  );

  const findings: ReconcileFinding[] = [];

  for (const task of recurringTasks) {
    const isMasterDone = getTaskCompletionState(task);
    const ended = isSeriesEndedBy(task.recurringEndDate, now);

    if (isMasterDone && !ended) {
      findings.push({
        id: `completed_master_active_series:${task.id}`,
        kind: 'completed_master_active_series',
        taskId: task.id,
        title: task.title,
        severity: 'high',
        summary: `Master is in "${task.columnName}" column but series has no past recurringEndDate.`,
        proposedAction: `Set recurringEndDate to ${todayJst} (end of day JST).`,
        safeToAutoApply: true
      });
    }

    if (task.dueDate && !ended) {
      const ageDays = Math.floor(
        (todayStartJst.getTime() - new Date(task.dueDate).getTime()) / (24 * 60 * 60 * 1000)
      );
      if (ageDays > staleDays) {
        findings.push({
          id: `stale_master_anchor:${task.id}`,
          kind: 'stale_master_anchor',
          taskId: task.id,
          title: task.title,
          severity: 'low',
          summary: `Recurring master anchor dueDate is ${ageDays}d old (${task.dueDate.toISOString().slice(0, 10)}).`,
          proposedAction:
            'No change required for expansion; keep non-recurring overdue filter active.',
          safeToAutoApply: false
        });
      }
    }

    if (!ended) {
      const uncappedOverdue = resolveRecurringInstances({
        tasks: [
          {
            ...task,
            description: task.description ?? undefined,
            dueDate: task.dueDate ? task.dueDate.toISOString() : undefined,
            priority: task.priority ?? undefined,
            labels: task.labels ?? undefined,
            recurringPattern: task.recurringPattern ?? undefined,
            recurringEndDate: task.recurringEndDate
              ? task.recurringEndDate.toISOString()
              : undefined,
            parentTaskId: task.parentTaskId ?? undefined,
            space: task.space ?? undefined,
            boardId: task.boardId ?? undefined,
            boardName: task.boardName ?? undefined,
            columnName: task.columnName ?? undefined,
            createdAt: task.createdAt.toISOString(),
            updatedAt: task.updatedAt.toISOString(),
            type: 'task'
          }
        ],
        windowStart: lookbackStart,
        windowEnd: todayStartJst,
        completionMap,
        exceptionsMap,
        mode: 'overdue',
        referenceNow: todayStartJst
      });

      if (uncappedOverdue.length > maxOverduePerTask) {
        findings.push({
          id: `overdue_pileup:${task.id}`,
          kind: 'overdue_pileup',
          taskId: task.id,
          title: task.title,
          severity: 'medium',
          summary: `${uncappedOverdue.length} uncompleted instances in last 30d (cap=${maxOverduePerTask}).`,
          proposedAction:
            'Review missed dates: skip obsolete instances or set recurringEndDate if ended.',
          safeToAutoApply: false
        });
      }
    }
  }

  const dupTasks = new Set<string>();
  for (const [key, count] of completionCounts.entries()) {
    if (count > 1) {
      const [taskId, completedDate] = key.split('|');
      if (!dupTasks.has(taskId)) {
        dupTasks.add(taskId);
        const taskTitle = allTasks.find((item) => item.id === taskId)?.title ?? taskId;
        findings.push({
          id: `duplicate_completions:${taskId}`,
          kind: 'duplicate_completions',
          taskId,
          title: taskTitle,
          severity: 'medium',
          summary: `Duplicate completion rows detected (e.g. ${completedDate} x${count}).`,
          proposedAction: 'Keep earliest completion row per (taskId, completedDate).',
          safeToAutoApply: true
        });
      }
    }
  }

  const applied: string[] = [];
  if (mode === 'apply' && Array.isArray(options.findingIds) && options.findingIds.length > 0) {
    const requested = new Set(options.findingIds);
    const approved = findings.filter(
      (finding) => requested.has(finding.id) && finding.safeToAutoApply
    );
    const applyTasks = approved.map(async (finding) => {
      if (finding.kind === 'completed_master_active_series') {
        await db
          .update(tasks)
          .set({
            recurringEndDate: normalizeRecurringEndDate(todayJst),
            updatedAt: new Date()
          })
          .where(and(eq(tasks.id, finding.taskId), eq(tasks.userId, userId)));
        applied.push(finding.id);
      } else if (finding.kind === 'duplicate_completions') {
        const rows = completions
          .filter((row) => row.taskId === finding.taskId)
          .toSorted((a, b) => a.completedAt.getTime() - b.completedAt.getTime());
        const seenDates = new Set<string>();
        const deleteIds: string[] = [];
        for (const row of rows) {
          if (seenDates.has(row.completedDate)) {
            deleteIds.push(row.id);
          } else {
            seenDates.add(row.completedDate);
          }
        }
        if (deleteIds.length > 0) {
          await Promise.all(
            deleteIds.map((id) => db.delete(taskCompletions).where(eq(taskCompletions.id, id)))
          );
        }
        applied.push(finding.id);
      }
    });
    await Promise.all(applyTasks);
  }

  return {
    mode,
    checkedTasks: allTasks.length,
    recurringTasks: recurringTasks.length,
    exceptionsCount: exceptions.length,
    findingCount: findings.length,
    findings,
    applied
  };
}
