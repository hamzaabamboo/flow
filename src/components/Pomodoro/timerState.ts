import type { ActivePomodoroState } from '../../shared/types';

const DURATIONS = {
  work: 25 * 60,
  'short-break': 5 * 60,
  'long-break': 15 * 60
};

const SESSIONS_BEFORE_LONG_BREAK = 4;

export const IDLE_TIMER: ActivePomodoroState = {
  type: 'work',
  duration: DURATIONS.work,
  timeLeft: DURATIONS.work,
  isRunning: false,
  completedSessions: 0
};

export const formatTime = (seconds: number) => {
  const minutes = Math.floor(seconds / 60);
  return `${String(minutes).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
};

export const getTimeLeft = (
  { isRunning, startTime, timeLeft }: ActivePomodoroState,
  now: number
) => {
  if (!isRunning || !startTime) return timeLeft;
  const elapsed = Math.floor((now - new Date(startTime).getTime()) / 1000);
  return Math.max(0, timeLeft - Math.max(0, elapsed));
};

export const getNextTimer = (
  timer: ActivePomodoroState,
  finished: boolean
): ActivePomodoroState => {
  const isWork = timer.type === 'work';
  const completedSessions = timer.completedSessions + (isWork && finished ? 1 : 0);
  const isLongBreak = finished && completedSessions % SESSIONS_BEFORE_LONG_BREAK === 0;
  const type = !isWork ? 'work' : isLongBreak ? 'long-break' : 'short-break';

  return {
    ...timer,
    type,
    duration: DURATIONS[type],
    timeLeft: DURATIONS[type],
    isRunning: false,
    completedSessions
  };
};

export const describeFinished = (finished: ActivePomodoroState, next: ActivePomodoroState) =>
  finished.type === 'work'
    ? {
        title: 'Pomodoro Complete!',
        body: `Great work! Time for a ${next.type === 'long-break' ? 'long' : 'short'} break.`
      }
    : { title: 'Break Complete!', body: 'Ready to focus again?' };
