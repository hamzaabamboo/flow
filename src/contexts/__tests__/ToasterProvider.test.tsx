import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextChange } from '../changeOrder';
import { ToasterProvider } from '../ToasterProvider';
import { useToaster, type ToastOptions, type UndoOption } from '../ToasterContext';

type Toast = (message: string, options?: ToastOptions) => void;

const tools: { toast?: Toast; forgetUndo?: (taskIds: string[]) => void } = {};
const Catcher = () => {
  Object.assign(tools, useToaster());
  return null;
};

const say: Toast = (message, options) => act(() => tools.toast!(message, options));
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const shown = () => screen.getByRole('status', { name: 'Messages' }).textContent;
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

const move = (name: string, run = vi.fn(), extra: Partial<UndoOption> = {}): ToastOptions => ({
  type: 'success',
  undo: {
    kind: 'move',
    key: name,
    taskId: name,
    name,
    title: 'Moved to Mon, Dec 28',
    startedAt: nextChange(),
    describe: (count) => `${count} tasks moved`,
    run,
    ...extra
  }
});
const done = (name: string, run = vi.fn()) =>
  move(name, run, { kind: 'task', title: 'Task completed' });

describe('messages', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    render(
      <ToasterProvider>
        <Catcher />
      </ToasterProvider>
    );
  });

  afterEach(() => vi.useRealTimers());

  it('should show one message at a time and let the next one replace it', () => {
    say('Saved', { type: 'success' });
    say('Task added to Office', { type: 'success' });
    expect(shown()).toBe('Task added to Office');
  });

  it('should leave sooner when there is nothing to undo', () => {
    say('Saved', { type: 'success' });
    wait(3000);
    expect(shown()).toBe('');

    say('Report', move('Report'));
    wait(7900);
    expect(shown()).toContain('Report');
    wait(100);
    expect(shown()).toBe('');
  });

  it('should undo several moves in a row together', () => {
    const undoFirst = vi.fn();
    const undoSecond = vi.fn();
    say('Report', move('Report', undoFirst));
    say('Notes', move('Notes', undoSecond));
    expect(shown()).toContain('2 tasks moved');
    expect(shown()).toContain('Report, Notes');

    press('Undo 2 moves');
    expect(undoFirst).toHaveBeenCalledTimes(1);
    expect(undoSecond).toHaveBeenCalledTimes(1);
    expect(shown()).toBe('');
  });

  it('should lead a task that was moved twice back to its first day', () => {
    const toFirstDay = vi.fn();
    const toSecondDay = vi.fn();
    say('Report', move('Report', toFirstDay));
    say('Report', move('Report', toSecondDay));
    press('Undo');
    expect(toFirstDay).toHaveBeenCalledTimes(1);
    expect(toSecondDay).not.toHaveBeenCalled();
  });

  it('should offer only the undo of the last kind of action', () => {
    const undoMove = vi.fn();
    const undoTask = vi.fn();
    say('Report', move('Report', undoMove));
    say('Notes', done('Notes', undoTask));
    press('Undo');
    expect(undoMove).not.toHaveBeenCalled();
    expect(undoTask).toHaveBeenCalledTimes(1);
  });

  it('should not let a success hide an error, and show it afterwards', () => {
    say('Failed to move task', { type: 'error' });
    say('Report', move('Report'));
    expect(shown()).toBe('Failed to move task');
    wait(4000);
    expect(shown()).toContain('Report');
  });

  it('should keep the undo when an error comes in between', () => {
    say('Report', move('Report'));
    say('Failed to update habit', { type: 'error' });
    expect(shown()).toBe('Failed to update habit');
    press('Close message');
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();
  });

  it('should show every error once', () => {
    say('No connection', { type: 'error' });
    say('No connection', { type: 'error' });
    say('Failed to update habit', { type: 'error' });
    press('Close message');
    expect(shown()).toBe('Failed to update habit');
    press('Close message');
    expect(shown()).toBe('');
  });

  it('should stay while a button has the focus and give the focus back', () => {
    const row = document.body.appendChild(document.createElement('button'));
    row.focus();
    say('Report', move('Report'));
    fireEvent.keyDown(window, { altKey: true, code: 'KeyT' });
    expect(screen.getByRole('button', { name: 'Undo' })).toHaveFocus();
    wait(20_000);
    expect(shown()).toContain('Report');

    press('Undo');
    expect(row).toHaveFocus();
    row.remove();
  });

  it('should not hold the next message for a button that is gone', () => {
    say('Report', move('Report'));
    fireEvent.keyDown(window, { altKey: true, code: 'KeyT' });
    say('Failed to update habit', { type: 'error' });
    wait(4000);
    expect(shown()).toContain('Report');
  });

  it('should treat a reminder like an error and keep the undo behind it', () => {
    say('Report', done('Report'));
    say('Time for a break', { type: 'success', isReminder: true });
    say('Notes', done('Notes'));
    expect(shown()).toBe('Time for a break');
    wait(4000);
    expect(screen.getByRole('button', { name: 'Undo 2 tasks' })).toBeInTheDocument();
  });

  it('should show a second error before a success that waits', () => {
    say('No connection', { type: 'error' });
    say('Report', move('Report'));
    say('Failed to update habit', { type: 'error' });
    press('Close message');
    expect(shown()).toBe('Failed to update habit');
    press('Close message');
    expect(shown()).toContain('Report');
  });

  it('should withdraw the undo of a task that was changed again', () => {
    const undoReport = vi.fn();
    const undoNotes = vi.fn();
    say('Report', move('Report', undoReport));
    say('Notes', move('Notes', undoNotes));
    act(() => tools.forgetUndo!(['Report']));
    expect(shown()).toContain('Moved to Mon, Dec 28');
    press('Undo');
    expect(undoReport).not.toHaveBeenCalled();
    expect(undoNotes).toHaveBeenCalledTimes(1);

    say('Report', move('Report'));
    act(() => tools.forgetUndo!(['Report']));
    expect(shown()).toBe('');
  });

  it('should not bring a withdrawn undo back with a late answer', () => {
    const late = move('Report');
    act(() => tools.forgetUndo!(['Report']));
    say('Report', { ...late, undo: { ...late.undo!, startedAt: 0 } });
    expect(shown()).toBe('');
  });

  it('should not jump back to a place he has left', () => {
    const [row, field] = ['row', 'field'].map((name) => {
      const button = document.body.appendChild(document.createElement('button'));
      button.textContent = name;
      return button;
    });
    row.focus();
    say('Report', move('Report'));
    fireEvent.keyDown(window, { altKey: true, code: 'KeyT' });
    act(() => field.focus());
    press('Close message');
    expect(field).toHaveFocus();
    row.remove();
    field.remove();
  });

  it('should follow the order of the taps, not of the answers', () => {
    const toMonday = vi.fn();
    const toTuesday = vi.fn();
    say('Report', move('Report', toTuesday, { startedAt: 100_002, title: 'Moved to Wed' }));
    say('Report', move('Report', toMonday, { startedAt: 100_001, title: 'Moved to Tue' }));
    expect(shown()).toContain('Moved to Wed');
    press('Undo');
    expect(toMonday).toHaveBeenCalledTimes(1);
    expect(toTuesday).not.toHaveBeenCalled();
  });
});
