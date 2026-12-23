import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { isSameDay } from 'date-fns';

export const useToday = () => {
  const [today, setToday] = useState(() => new Date());

  useEffect(() => {
    const refresh = () =>
      setToday((current) => (isSameDay(current, new Date()) ? current : new Date()));

    const interval = setInterval(refresh, 60 * 1000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });

    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, []);

  return today;
};
