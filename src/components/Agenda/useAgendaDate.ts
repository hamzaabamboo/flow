import { useCallback, useEffect, useState } from 'react';
import { toJstDateKey } from '../../shared/utils/timezone';

const DATE_PARAM = 'date';
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

const readDateParam = () => {
  if (typeof window === 'undefined') return null;
  const value = new URLSearchParams(window.location.search).get(DATE_PARAM);
  return value && DATE_KEY.test(value) && !Number.isNaN(Date.parse(value)) ? value : null;
};

const writeDateParam = (dateKey: string | null) => {
  const url = new URL(window.location.href);
  if (dateKey) url.searchParams.set(DATE_PARAM, dateKey);
  else url.searchParams.delete(DATE_PARAM);
  window.history.replaceState({}, '', `${url.pathname}${url.search}`);
};

const currentDay = () => toJstDateKey(new Date());

/**
 * The day shown on the agenda. Without a date in the URL it follows today across midnight.
 */
export function useAgendaDate() {
  const [today, setToday] = useState(currentDay);
  const [pinnedDate, setPinnedDate] = useState(readDateParam);

  const selectDate = useCallback((dateKey: string) => {
    const pinned = dateKey === currentDay() ? null : dateKey;
    setPinnedDate(pinned);
    writeDateParam(pinned);
  }, []);

  useEffect(() => {
    const refreshToday = () => setToday(currentDay());
    const readUrl = () => setPinnedDate(readDateParam());
    const timer = setInterval(refreshToday, 30 * 1000);

    document.addEventListener('visibilitychange', refreshToday);
    window.addEventListener('popstate', readUrl);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshToday);
      window.removeEventListener('popstate', readUrl);
    };
  }, []);

  return { selectedDate: pinnedDate ?? today, today, selectDate };
}
