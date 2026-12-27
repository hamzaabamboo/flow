import { createContext, useContext } from 'react';

export interface UndoOption {
  /** Undos of the same kind add up: "Undo 2 moves" */
  kind: 'move' | 'task';
  /** One undo per key: a task, or one date of a repeating task */
  key: string;
  /** Another change of this task withdraws the undo */
  taskId: string;
  name: string;
  title: string;
  describe: (count: number) => string;
  startedAt: number;
  run: () => void;
}

export interface ToastOptions {
  title?: string;
  type?: 'success' | 'error' | 'info' | 'warning';
  duration?: number;
  action?: { label: string; onClick: () => void };
  undo?: UndoOption;
  /** Stays until it was shown long enough, like an error */
  isReminder?: boolean;
}

export const ToasterContext = createContext<{
  toast?: (message: string, options?: ToastOptions) => void;
  forgetUndo?: (taskIds: string[]) => void;
}>({});

export const useToaster = () => useContext(ToasterContext);
