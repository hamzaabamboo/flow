const OPEN_QUICK_ADD_EVENT = 'hamflow:open-quick-add';

export const openQuickAdd = (dueDay?: string) =>
  window.dispatchEvent(new CustomEvent(OPEN_QUICK_ADD_EVENT, { detail: dueDay }));

export const onOpenQuickAdd = (listener: (dueDay?: string) => void) => {
  const handleOpen = (e: Event) => listener((e as CustomEvent<string | undefined>).detail);
  window.addEventListener(OPEN_QUICK_ADD_EVENT, handleOpen);
  return () => window.removeEventListener(OPEN_QUICK_ADD_EVENT, handleOpen);
};
