const OPEN_QUICK_ADD_EVENT = 'hamflow:open-quick-add';

export const openQuickAdd = () => window.dispatchEvent(new Event(OPEN_QUICK_ADD_EVENT));

export const onOpenQuickAdd = (listener: () => void) => {
  window.addEventListener(OPEN_QUICK_ADD_EVENT, listener);
  return () => window.removeEventListener(OPEN_QUICK_ADD_EVENT, listener);
};
