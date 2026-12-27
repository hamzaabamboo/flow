import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Database } from '../../db';

const { sendToHamBot, sendInApp, loadReminderTask, configured } = vi.hoisted(() => ({
  sendToHamBot: vi.fn(),
  sendInApp: vi.fn(),
  loadReminderTask: vi.fn(),
  configured: { value: true }
}));

vi.mock('../../integrations/hambot', () => ({
  HamBotIntegration: class {
    isConfigured = () => configured.value;
    sendReminder = sendToHamBot;
  }
}));
vi.mock('../../websocket', () => ({ wsManager: { sendReminder: sendInApp } }));
vi.mock('../reminder-sync', () => ({ loadReminderTask, loadSeriesState: async () => ({}) }));

import { deliverDueReminders } from '../reminder-delivery';

const due = new Date('2026-12-24T18:00:00+09:00');
const minutesBeforeDue = (minutes: number) => new Date(due.getTime() - minutes * 60000);
const reminder = (id: string, minutes: number, extra: Record<string, unknown> = {}) => ({
  id,
  userId: 'u1',
  taskId: 't1',
  reminderTime: minutesBeforeDue(minutes),
  message: `Task due in ${minutes} minutes: Dentist`,
  sent: false,
  ...extra
});
const task = {
  id: 't1',
  userId: 'u1',
  title: 'Dentist',
  dueDate: due,
  labels: [],
  recurringPattern: null,
  reminderMinutesBefore: null,
  column: { name: 'To Do', board: { id: 'b1', settings: {} } }
};

const createDb = (rows: unknown[]) => {
  const settle = vi.fn().mockResolvedValue(undefined);
  const db = {
    select: () => ({ from: () => ({ where: () => ({ orderBy: async () => rows }) }) }),
    update: () => ({ set: () => ({ where: settle }) })
  };
  return { db: db as unknown as Database, settle };
};

describe('deliverDueReminders', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    configured.value = true;
    sendToHamBot.mockResolvedValue(true);
    loadReminderTask.mockResolvedValue(task);
  });

  it('sends the reminder with a link to its task', async () => {
    const { db, settle } = createDb([reminder('r1', 15)]);
    await deliverDueReminders(db, minutesBeforeDue(15));
    expect(sendToHamBot).toHaveBeenCalledWith(
      'u1',
      'Task due in 15 minutes: Dentist',
      expect.stringMatching(/\/board\/b1\?task=\w+$/)
    );
    expect(settle).toHaveBeenCalledTimes(1);
  });

  it('keeps a refused reminder for the next run without repeating it in the app', async () => {
    sendToHamBot.mockResolvedValue(false);
    const { db, settle } = createDb([reminder('retry', 15)]);
    await deliverDueReminders(db, minutesBeforeDue(15));
    await deliverDueReminders(db, minutesBeforeDue(14));
    expect(settle).not.toHaveBeenCalled();
    expect(sendToHamBot).toHaveBeenCalledTimes(2);
    expect(sendInApp).toHaveBeenCalledTimes(1);
  });

  it('sends only the latest of several reminders for one task, with the real time left', async () => {
    const { db, settle } = createDb([
      reminder('r1', 180, { message: 'Task due in 3 hours: Dentist' }),
      reminder('r2', 60, { message: 'Task due in 1 hour: Dentist' })
    ]);
    await deliverDueReminders(db, minutesBeforeDue(40));
    expect(sendToHamBot.mock.calls.map(([, message]) => message)).toEqual([
      'Task due in 40 minutes: Dentist'
    ]);
    expect(settle).toHaveBeenCalledTimes(1);
  });

  it('says when the due time has passed', async () => {
    const { db } = createDb([reminder('r1', 15)]);
    await deliverDueReminders(db, minutesBeforeDue(-90));
    expect(sendToHamBot.mock.calls[0][1]).toBe('Task was due at 18:00: Dentist');
  });

  it.each([
    ['completed', { ...task, column: { name: 'Done', board: null } }],
    ['declined', { ...task, labels: ['status:not_going'] }],
    ['rescheduled', { ...task, dueDate: new Date('2026-12-30T10:00:00+09:00') }]
  ])('drops the reminder of a task that was %s', async (_name, changed) => {
    loadReminderTask.mockResolvedValue(changed);
    const { db, settle } = createDb([reminder('r1', 15)]);
    await deliverDueReminders(db, minutesBeforeDue(15));
    expect(sendToHamBot).not.toHaveBeenCalled();
    expect(settle).toHaveBeenCalledTimes(1);
  });

  it('drops reminders that are more than a day old', async () => {
    const { db, settle } = createDb([
      reminder('old', 0, { taskId: null, message: 'Habit reminder: Run' })
    ]);
    await deliverDueReminders(db, new Date(due.getTime() + 25 * 3600000));
    expect(sendToHamBot).not.toHaveBeenCalled();
    expect(settle).toHaveBeenCalledTimes(1);
  });

  it('still shows reminders in the app without HamBot', async () => {
    configured.value = false;
    const { db, settle } = createDb([
      reminder('habit', 0, { taskId: null, message: 'Habit reminder: Run' })
    ]);
    await deliverDueReminders(db, due);
    expect(sendInApp).toHaveBeenCalledWith('u1', 'Habit reminder: Run', null);
    expect(sendToHamBot).not.toHaveBeenCalled();
    expect(settle).toHaveBeenCalledTimes(1);
  });
});
