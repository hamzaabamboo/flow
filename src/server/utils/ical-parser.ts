import ical from 'node-ical';
import type { CalendarEvent } from '../../shared/types/calendar';
import {
  fromJstDayNumber,
  getJstDayStart,
  toJstDateKey,
  toJstDayNumber
} from '../../shared/utils/timezone';
import { logger } from '../logger';
import { fetchPublic } from './public-fetch';

type ICalDate = Date & { dateOnly?: boolean };

interface ICalEvent {
  type: string;
  summary?: string;
  description?: string;
  start?: ICalDate;
  end?: ICalDate;
  datetype?: string;
  status?: string;
  rrule?: {
    options?: { tzid?: string | null };
    between: (
      start: Date,
      end: Date,
      inc?: boolean,
      iterator?: (date: Date, i: number) => boolean
    ) => Date[];
  };
  exdate?: Record<string, ICalDate>;
  recurrences?: Record<string, ICalEvent & { recurrenceid?: ICalDate }>;
  uid?: string;
  location?: string;
  [key: string]: unknown;
}

type ICalData = Record<string, ICalEvent>;

interface Occurrence {
  id: string;
  component: ICalEvent;
  start: Date;
  end: Date;
  allDay: boolean;
}

const CACHE_TTL = 5 * 60 * 1000;
const RETRY_DELAY = 60 * 1000;
const FETCH_TIMEOUT = 8 * 1000;
const MAX_FEED_BYTES = 10 * 1024 * 1024;
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

const icalCache = new Map<string, { data: ICalData; expiresAt: number }>();
const recentFailures = new Map<string, { error: unknown; retryAt: number }>();

const toHttpUrl = (url: string) => url.replace(/^webcals?:/i, 'https:');

const readLimited = (response: Response, stop: AbortController): Promise<string> => {
  let size = 0;
  const limit = new TransformStream<Uint8Array, Uint8Array>({
    transform: (chunk, controller) => {
      size += chunk.byteLength;
      if (size <= MAX_FEED_BYTES) {
        controller.enqueue(chunk);
        return;
      }
      controller.error(new Error('The calendar is larger than 10 MB'));
      stop.abort();
    }
  });
  return new Response(response.body?.pipeThrough(limit)).text();
};

async function downloadIcal(url: string): Promise<ICalData> {
  const stop = new AbortController();
  const response = await fetchPublic(toHttpUrl(url), {
    headers: { 'User-Agent': 'HamFlow/1.0' },
    signal: AbortSignal.any([AbortSignal.timeout(FETCH_TIMEOUT), stop.signal])
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch iCal feed: ${response.status} ${response.statusText}`);
  }

  const data = ical.parseICS(await readLimited(response, stop)) as ICalData;
  icalCache.set(url, { data, expiresAt: Date.now() + CACHE_TTL });
  recentFailures.delete(url);
  return data;
}

/**
 * Fetch and parse an iCal feed. A feed that stops answering keeps its last known events.
 */
export async function fetchAndParseIcal(url: string): Promise<ICalData> {
  const cached = icalCache.get(url);
  if (cached && Date.now() < cached.expiresAt) return cached.data;

  const failure = recentFailures.get(url);
  if (!cached && failure && Date.now() < failure.retryAt) throw failure.error;

  try {
    return await downloadIcal(url);
  } catch (error) {
    logger.error(error, 'Failed to fetch or parse iCal feed');
    if (cached) {
      cached.expiresAt = Date.now() + RETRY_DELAY;
      return cached.data;
    }
    recentFailures.set(url, { error, retryAt: Date.now() + RETRY_DELAY });
    throw error;
  }
}

const localDateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

// rrule returns zoned occurrences shifted by the offset of the machine it runs on
const undoServerOffset = (occurrence: Date, tzid: string | null | undefined) =>
  tzid ? new Date(occurrence.getTime() + occurrence.getTimezoneOffset() * MINUTE_MS) : occurrence;

const isAllDay = (component: ICalEvent) =>
  component.datetype === 'date' || component.start?.dateOnly === true;

const singleOccurrence = (component: ICalEvent, id: string): Occurrence | null => {
  if (!component.start) return null;
  const allDay = isAllDay(component);
  const toDate = (date: Date) => (allDay ? getJstDayStart(localDateKey(date)) : new Date(date));
  const start = toDate(component.start);
  const end = component.end ? toDate(component.end) : start;
  return {
    id,
    component,
    start,
    end: allDay && end <= start ? new Date(start.getTime() + DAY_MS) : end,
    allDay
  };
};

const recurringOccurrences = (
  component: ICalEvent,
  key: string,
  startDate: Date,
  endDate: Date
): Occurrence[] => {
  const allDay = isAllDay(component);
  const duration = component.end
    ? Math.max(0, component.end.getTime() - component.start!.getTime())
    : 0;
  const length = allDay ? Math.max(DAY_MS, Math.round(duration / DAY_MS) * DAY_MS) : duration;
  const overrides = Object.values(component.recurrences ?? {});
  const excludedDates = [
    ...Object.values(component.exdate ?? {}),
    ...overrides.flatMap((override) => override.recurrenceid ?? [])
  ];
  const excludedTimes = new Set(excludedDates.map((date) => date.getTime()));
  const excludedDays = new Set(
    excludedDates.filter((date) => date.dateOnly).map((date) => localDateKey(date))
  );

  const regular = component
    .rrule!.between(
      new Date(startDate.getTime() - length - DAY_MS),
      new Date(endDate.getTime() + DAY_MS),
      true
    )
    .map((occurrence) =>
      allDay
        ? getJstDayStart(occurrence.toISOString().slice(0, 10))
        : undoServerOffset(occurrence, component.rrule!.options?.tzid)
    )
    .filter(
      (start) => !excludedTimes.has(start.getTime()) && !excludedDays.has(toJstDateKey(start))
    )
    .map((start) => ({
      id: `${key}-${start.getTime()}`,
      component,
      start,
      end: new Date(start.getTime() + length),
      allDay
    }));

  const changed = overrides.flatMap(
    (override) =>
      singleOccurrence(
        { ...component, ...override },
        `${key}-${override.recurrenceid?.getTime() ?? override.start?.getTime()}`
      ) ?? []
  );
  return [...regular, ...changed];
};

const splitByDay = (
  { id, component, start, end, allDay }: Occurrence,
  windowStart: Date,
  windowEnd: Date
) => {
  if (!allDay && end.getTime() - start.getTime() < DAY_MS) return [{ id, component, date: start }];

  const firstDay = toJstDayNumber(start);
  const lastDay = toJstDayNumber(new Date(end.getTime() - 1));
  const from = Math.max(firstDay, toJstDayNumber(windowStart));
  const to = Math.min(lastDay, toJstDayNumber(windowEnd));
  return Array.from({ length: Math.max(0, to - from + 1) }, (_, offset) => {
    const day = from + offset;
    if (day === firstDay) return { id, component, date: start };
    const date = fromJstDayNumber(day);
    return { id: `${id}-${toJstDateKey(date)}`, component, date };
  });
};

/**
 * Convert iCal events to CalendarEvent format, with one entry for each JST day an event covers
 */
export function convertIcalToEvents(
  icalData: ICalData,
  startDate: Date,
  endDate: Date,
  calendarId: string,
  calendarName: string,
  calendarColor: string
): CalendarEvent[] {
  const events: CalendarEvent[] = [];

  for (const [key, component] of Object.entries(icalData)) {
    if (component.type !== 'VEVENT') continue;

    try {
      const occurrences = component.rrule
        ? recurringOccurrences(component, key, startDate, endDate)
        : [singleOccurrence(component, key)].filter((item) => item !== null);

      for (const day of occurrences.flatMap((item) => splitByDay(item, startDate, endDate))) {
        if (day.component.status === 'CANCELLED') continue;
        if (day.date < startDate || day.date > endDate) continue;
        events.push({
          id: day.id,
          title: day.component.summary || 'Untitled Event',
          description: day.component.description || undefined,
          dueDate: day.date,
          type: 'external',
          externalCalendarId: calendarId,
          externalCalendarName: calendarName,
          externalCalendarColor: calendarColor,
          isExternal: true,
          completed: false,
          labels: [],
          subtasks: []
        });
      }
    } catch (error) {
      logger.error(error, `Failed to process iCal event: ${key}`);
    }
  }

  return events;
}

/**
 * Validate an iCal URL by attempting to fetch and parse it
 */
export async function validateIcalUrl(url: string): Promise<{ valid: boolean; error?: string }> {
  try {
    if (!['http:', 'https:'].includes(new URL(toHttpUrl(url)).protocol)) {
      return {
        valid: false,
        error: 'URL must use HTTP or HTTPS protocol'
      };
    }

    await downloadIcal(url);
    return { valid: true };
  } catch (error) {
    logger.error(error, 'iCal URL validation failed');
    return {
      valid: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}
