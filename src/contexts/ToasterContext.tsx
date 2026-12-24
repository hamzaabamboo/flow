import { createContext, useContext } from 'react';

export interface ToastOptions {
  title?: string;
  type?: 'success' | 'error' | 'info' | 'warning';
  duration?: number;
  action?: { label: string; onClick: () => void };
}

export const ToasterContext = createContext<{
  toast?: (message: string, options?: ToastOptions) => void;
}>({});

export const useToaster = () => useContext(ToasterContext);
