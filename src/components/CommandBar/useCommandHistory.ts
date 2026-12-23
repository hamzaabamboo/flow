import { useCallback, useEffect, useState } from 'react';
import { COMMAND_HISTORY_KEY } from '../../utils/offline-cache';

const HISTORY_LIMIT = 20;

export function useCommandHistory() {
  const [commands, setCommands] = useState<string[]>([]);
  const [index, setIndex] = useState(-1);

  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(COMMAND_HISTORY_KEY) ?? '[]');
      if (Array.isArray(saved)) setCommands(saved);
    } catch {
      localStorage.removeItem(COMMAND_HISTORY_KEY);
    }
  }, []);

  const rewind = useCallback(() => setIndex(-1), []);

  const remember = (command: string) => {
    if (!command) return;
    const next = [command, ...commands.filter((saved) => saved !== command)].slice(
      0,
      HISTORY_LIMIT
    );
    setCommands(next);
    localStorage.setItem(COMMAND_HISTORY_KEY, JSON.stringify(next));
  };

  const step = (offset: 1 | -1): string | null => {
    if (commands.length === 0) return null;
    const next = Math.min(Math.max(index + offset, -1), commands.length - 1);
    setIndex(next);
    return commands[next] ?? '';
  };

  return { commands, remember, rewind, step };
}
