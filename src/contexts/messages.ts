import type { ToastOptions, UndoOption } from './ToasterContext';

export interface Message extends ToastOptions {
  id: number;
  text: string;
  undone: UndoOption[];
}

export interface MessageState {
  current?: Message;
  waiting: Message[];
  /** When a task last lost its undo: an answer to an older change must not bring it back */
  withdrawn: Record<string, number>;
}

export type MessageEvent =
  | { type: 'add'; message: Message }
  | { type: 'close'; id: number }
  | { type: 'forget'; taskIds: string[]; at: number };

const MAX_IMPORTANT = 5;
const WITH_BUTTON_MS = 8000;
const PLAIN_MS = 3000;
const MAKE_ROOM_MS = 4000;

export const NO_MESSAGES: MessageState = { waiting: [], withdrawn: {} };

const isImportant = ({ type, isReminder }: Message) => type === 'error' || Boolean(isReminder);

const lastStart = ({ undo }: Message) => undo?.startedAt ?? 0;

const merge = (last: Message, next: Message): Message | undefined => {
  const kind = next.undo?.kind;
  if (!kind || last.undo?.kind !== kind) return undefined;
  // Of one item changed twice only the first undo leads back to where it was. Answers of the
  // server may arrive in another order than the taps.
  const undone = [...last.undone, ...next.undone]
    .toSorted((a, b) => a.startedAt - b.startedAt)
    .filter((undo, index, all) => all.findIndex(({ key }) => key === undo.key) === index);
  return { ...(lastStart(last) > lastStart(next) ? last : next), id: next.id, undone };
};

/** Errors and reminders come first, and one plain message may wait behind them */
const queue = (waiting: Message[], next: Message): Message[] => {
  const all = [...waiting, next];
  const important = all.filter(isImportant).slice(0, MAX_IMPORTANT);
  const [plain, later] = all.filter((message) => !isImportant(message));
  if (!plain) return important;
  return [...important, later ? (merge(plain, later) ?? later) : plain];
};

type Shown = Omit<MessageState, 'withdrawn'>;

function add({ current, waiting }: Shown, next: Message): Shown {
  if (!current) return { current: next, waiting };

  const merged = merge(current, next);
  if (merged) return { current: merged, waiting };

  if (!isImportant(current)) {
    const keepsUndo = isImportant(next) && current.undo;
    return { current: next, waiting: keepsUndo ? queue(waiting, current) : waiting };
  }
  const isSame = ({ text, type }: Message) => text === next.text && type === next.type;
  if (isSame(current)) return { current: next, waiting };
  if (isImportant(next) && waiting.some(isSame)) return { current, waiting };
  return { current, waiting: queue(waiting, next) };
}

function forget({ current, waiting }: Shown, taskIds: string[]): Shown {
  const strip = (message: Message): Message[] => {
    if (!message.undo) return [message];
    const undone = message.undone.filter(({ taskId }) => !taskIds.includes(taskId));
    if (undone.length === message.undone.length) return [message];
    return undone.length > 0 ? [{ ...message, ...describeRest(undone), undone }] : [];
  };
  const [next, ...rest] = [...(current ? strip(current) : []), ...waiting.flatMap(strip)];
  return { current: next, waiting: rest };
}

const describeRest = (undone: UndoOption[]) => {
  const last = undone.at(-1)!;
  return { undo: last, title: last.title, text: last.name };
};

export function messageReducer(state: MessageState, event: MessageEvent): MessageState {
  const { withdrawn } = state;
  if (event.type === 'add') {
    const { undo } = event.message;
    if (undo && undo.startedAt < (withdrawn[undo.taskId] ?? 0)) return state;
    return { ...add(state, event.message), withdrawn };
  }
  if (event.type === 'forget') {
    const { taskIds, at } = event;
    const added = Object.fromEntries(taskIds.map((taskId) => [taskId, at]));
    return { ...forget(state, taskIds), withdrawn: { ...withdrawn, ...added } };
  }
  if (state.current?.id !== event.id) return state;
  const [next, ...waiting] = state.waiting;
  return { current: next, waiting, withdrawn };
}

export function getDuration(message: Message, isOtherWaiting: boolean) {
  if (isImportant(message)) return isOtherWaiting ? MAKE_ROOM_MS : WITH_BUTTON_MS;
  return message.duration ?? (message.undo || message.action ? WITH_BUTTON_MS : PLAIN_MS);
}

export function describeMessage({ text, title, action, undo, undone }: Message) {
  if (!undo) return { title, text, action };
  const count = undone.length;
  const undoAll = () => undone.forEach(({ run }) => run());
  if (count === 1) {
    return { title: undo.title, text: undo.name, action: { label: 'Undo', onClick: undoAll } };
  }
  return {
    title: undo.describe(count),
    text: undone.map(({ name }) => name).join(', '),
    action: { label: `Undo ${count} ${undo.kind}s`, onClick: undoAll }
  };
}
