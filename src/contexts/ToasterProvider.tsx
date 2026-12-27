import type { ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import { MessageBar } from '../components/Layout/MessageBar';
import { setGlobalToast } from '../hooks/useWebSocket';
import { nextChange } from './changeOrder';
import { messageReducer, NO_MESSAGES } from './messages';
import { ToasterContext, type ToastOptions } from './ToasterContext';

export function ToasterProvider({ children }: { children: ReactNode }) {
  const [{ current, waiting }, dispatch] = useReducer(messageReducer, NO_MESSAGES);
  const lastId = useRef(0);

  const toast = useCallback((text: string, options?: ToastOptions) => {
    lastId.current += 1;
    const undone = options?.undo ? [options.undo] : [];
    dispatch({
      type: 'add',
      message: { type: 'info', ...options, id: lastId.current, text, undone }
    });
  }, []);

  useEffect(() => {
    setGlobalToast((text, options) => toast(text, { ...options, isReminder: true }));
  }, [toast]);

  const forgetUndo = useCallback(
    (taskIds: string[]) => dispatch({ type: 'forget', taskIds, at: nextChange() }),
    []
  );

  const value = useMemo(() => ({ toast, forgetUndo }), [toast, forgetUndo]);

  return (
    <ToasterContext.Provider value={value}>
      {children}
      <MessageBar
        message={current}
        isOtherWaiting={waiting.length > 0}
        onClose={(id) => dispatch({ type: 'close', id })}
      />
    </ToasterContext.Provider>
  );
}
