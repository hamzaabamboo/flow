import type { ReactNode } from 'react';
import { Check, Inbox, CalendarClock, List, MoveRight, Timer } from 'lucide-react';

export interface CommandSuggestion {
  action: string;
  data: Record<string, unknown>;
  description?: string;
  understood?: boolean;
}

interface CommandAction {
  label: string;
  icon: ReactNode;
  success: string;
  path?: string;
}

const inboxIcon = <Inbox width="20" height="20" />;
const checkIcon = <Check width="20" height="20" />;
const timerIcon = <Timer width="20" height="20" />;

const COMMAND_ACTIONS: Record<string, CommandAction> = {
  create_task: {
    label: 'Create Task',
    icon: inboxIcon,
    success: 'Task added to inbox',
    path: '/inbox'
  },
  create_inbox_item: {
    label: 'Add to Inbox',
    icon: inboxIcon,
    success: 'Added to inbox for processing',
    path: '/inbox'
  },
  create_reminder: {
    label: 'Create Reminder',
    icon: <CalendarClock width="20" height="20" />,
    success: 'Reminder created',
    path: '/'
  },
  complete_task: { label: 'Complete Task', icon: checkIcon, success: 'Task completed' },
  move_task: {
    label: 'Move Task',
    icon: <MoveRight width="20" height="20" />,
    success: 'Task moved'
  },
  list_tasks: {
    label: 'Open Tasks',
    icon: <List width="20" height="20" />,
    success: 'Tasks opened'
  },
  start_pomodoro: { label: 'Start Timer', icon: timerIcon, success: 'Focus timer started' },
  stop_pomodoro: { label: 'Pause Timer', icon: timerIcon, success: 'Focus timer paused' }
};

const UNKNOWN_ACTION: CommandAction = {
  label: 'Execute',
  icon: checkIcon,
  success: 'Action completed'
};

export const getCommandAction = (action: string) => COMMAND_ACTIONS[action] ?? UNKNOWN_ACTION;
