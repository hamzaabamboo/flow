import { useState, useEffect } from 'react';
import { Clock, AlertTriangle } from 'lucide-react';
import { Text } from './text';
import { Badge } from './badge';
import { HStack } from 'styled-system/jsx';

interface CountdownProps {
  targetDate: string | Date;
  size?: 'sm' | 'md';
  showIcon?: boolean;
}

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function describeCountdown(target: number, now: number) {
  const difference = target - now;
  const isOverdue = difference <= 0;
  const span = Math.abs(difference);
  const days = Math.floor(span / DAY);
  const hours = Math.floor((span % DAY) / HOUR);
  const minutes = Math.floor((span % HOUR) / MINUTE);
  const seconds = Math.floor((span % MINUTE) / SECOND);
  const ticksEachSecond = !isOverdue && span < HOUR;

  let text: string;
  if (days > 0) text = `${days}d ${hours}h ${minutes}m`;
  else if (hours > 0) text = `${hours}h ${minutes}m`;
  else if (!ticksEachSecond) text = minutes > 0 ? `${minutes}m` : '<1m';
  else if (minutes > 0) text = `${minutes}m ${seconds}s`;
  else text = `${seconds}s`;

  return {
    text,
    isOverdue,
    totalMinutes: Math.floor(span / MINUTE),
    nextTickIn: ticksEachSecond
      ? (span % SECOND) + 1
      : isOverdue
        ? MINUTE - (span % MINUTE)
        : (span % MINUTE) + 1
  };
}

export function Countdown({ targetDate, size = 'sm', showIcon = true }: CountdownProps) {
  const target = new Date(targetDate).getTime();
  const [timeLeft, setTimeLeft] = useState(() => describeCountdown(target, Date.now()));

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const next = describeCountdown(target, Date.now());
      setTimeLeft(next);
      timer = setTimeout(tick, next.nextTickIn);
    };
    tick();
    return () => clearTimeout(timer);
  }, [target]);

  const colorPalette = timeLeft.isOverdue
    ? 'red'
    : timeLeft.totalMinutes < 60
      ? 'orange'
      : timeLeft.totalMinutes < 1440
        ? 'yellow'
        : 'green';
  const label = `${timeLeft.isOverdue ? 'Overdue ' : ''}${timeLeft.text}`;
  const iconSize = size === 'md' ? '16' : '12';
  const icon =
    showIcon &&
    (timeLeft.isOverdue ? (
      <AlertTriangle width={iconSize} height={iconSize} />
    ) : (
      <Clock width={iconSize} height={iconSize} />
    ));

  if (size === 'md') {
    return (
      <HStack gap="2" alignItems="center">
        {icon}
        <Badge size="sm" colorPalette={colorPalette}>
          {label}
        </Badge>
      </HStack>
    );
  }

  const isUrgent = timeLeft.isOverdue || timeLeft.totalMinutes < 60;
  return (
    <HStack gap="1" alignItems="center">
      {icon}
      <Text
        color={timeLeft.isOverdue ? 'red.11' : isUrgent ? 'orange.11' : 'fg.muted'}
        fontSize="xs"
        fontWeight={isUrgent ? 'semibold' : 'normal'}
        whiteSpace="nowrap"
      >
        {label}
      </Text>
    </HStack>
  );
}

export default Countdown;
