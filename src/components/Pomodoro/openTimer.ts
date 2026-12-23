const OPEN_TIMER_EVENT = 'hamflow:open-timer';

export const openTimer = () => window.dispatchEvent(new Event(OPEN_TIMER_EVENT));

export const onOpenTimer = (listener: () => void) => {
  window.addEventListener(OPEN_TIMER_EVENT, listener);
  return () => window.removeEventListener(OPEN_TIMER_EVENT, listener);
};
