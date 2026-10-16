import ical from 'node-ical';
import type { CalendarEvent } from '../../shared/types/calendar';
import { logger } from '../logger';

interface ICalEvent {
  type: string;
  summary?: string;
  description?: string;
  start?: Date;
  end?: Date;
  rrule?: {
    between: (
      start: Date,
      end: Date,
      inc?: boolean,
      iterator?: (date: Date, i: number) => boolean
    ) => Date[];
  };
  uid?: string;
  location?: string;
  [key: string]: unknown;
}

// In-memory cache for iCal feeds
// Cache TTL: 5 minutes
const CACHE_TTL = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 8;
const MAX_FEED_BYTES = 1024 * 1024;
const FETCH_TIMEOUT = 5000;
const MAX_OCCURRENCES = 1000;
const MAX_EVENTS = 10000;
const icalCache = new Map<string, { data: Record<string, ICalEvent>; timestamp: number }>();
const pendingFeeds = new Map<string, Promise<Record<string, ICalEvent>>>();

/**
 * Fetch and parse an iCal feed from a URL (with in-memory caching)
 */
export async function fetchAndParseIcal(url: string): Promise<Record<string, ICalEvent>> {
  const now = Date.now();
  for (const [key, entry] of icalCache) {
    if (now - entry.timestamp >= CACHE_TTL) icalCache.delete(key);
  }
  const cached = icalCache.get(url);
  if (cached) return cached.data;
  const pending = pendingFeeds.get(url);
  if (pending) return pending;
  if (pendingFeeds.size >= MAX_CACHE_ENTRIES) {
    throw new Error('External calendar fetch capacity exceeded');
  }
  const request = fetchFeed(url);
  pendingFeeds.set(url, request);
  try {
    return await request;
  } finally {
    pendingFeeds.delete(url);
  }
}

async function fetchFeed(url: string): Promise<Record<string, ICalEvent>> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'HamFlow/1.0'
      }
    });

    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`Failed to fetch iCal feed: ${response.status} ${response.statusText}`);
    }

    if (Number(response.headers.get('content-length')) > MAX_FEED_BYTES) {
      await response.body?.cancel();
      throw new RangeError('External calendar feed exceeds 1 MiB');
    }
    const reader = response.body?.getReader();
    if (!reader) throw new Error('External calendar feed has no body');
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_FEED_BYTES) {
          await reader.cancel();
          throw new RangeError('External calendar feed exceeds 1 MiB');
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const icsData = new TextDecoder().decode(bytes);
    const parsed = await ical.async.parseICS(icsData);

    while (icalCache.size >= MAX_CACHE_ENTRIES) {
      const oldest = icalCache.keys().next().value;
      if (oldest === undefined) break;
      icalCache.delete(oldest);
    }
    icalCache.set(url, {
      data: parsed as Record<string, ICalEvent>,
      timestamp: Date.now()
    });

    return parsed as Record<string, ICalEvent>;
  } catch (error) {
    logger.error(error, 'Failed to fetch or parse iCal feed');
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Convert iCal events to CalendarEvent format
 */
export function convertIcalToEvents(
  icalData: Record<string, ICalEvent>,
  startDate: Date,
  endDate: Date,
  calendarId: string,
  calendarName: string,
  calendarColor: string
): CalendarEvent[] {
  const duration = endDate.getTime() - startDate.getTime();
  if (!Number.isFinite(duration) || duration < 0 || duration > 366 * 24 * 60 * 60 * 1000) {
    throw new RangeError('External calendar range must be valid and at most 366 days');
  }
  const events: CalendarEvent[] = [];

  for (const [key, component] of Object.entries(icalData)) {
    // Only process VEVENT components
    if (component.type !== 'VEVENT') {
      continue;
    }

    try {
      // Handle recurring events
      if (component.rrule) {
        const occurrences = component.rrule.between(startDate, endDate, true, (_date, index) => {
          if (index >= MAX_OCCURRENCES) {
            throw new RangeError('External calendar recurrence exceeds 1000 occurrences');
          }
          return true;
        });

        for (const occurrence of occurrences) {
          events.push(
            createCalendarEvent(
              component,
              occurrence,
              calendarId,
              calendarName,
              calendarColor,
              `${key}-${occurrence.getTime()}`
            )
          );
        }
      } else if (component.start) {
        // Single event - check if it falls within the date range
        const eventStart = new Date(component.start);
        if (eventStart >= startDate && eventStart <= endDate) {
          events.push(
            createCalendarEvent(
              component,
              component.start,
              calendarId,
              calendarName,
              calendarColor,
              key
            )
          );
        }
      }
      if (events.length > MAX_EVENTS) {
        throw new RangeError('External calendar exceeds 10000 events');
      }
    } catch (error) {
      if (error instanceof RangeError) throw error;
      logger.error(error, `Failed to process iCal event: ${key}`);
      // Continue processing other events
    }
  }

  return events;
}

/**
 * Create a CalendarEvent from an iCal component
 */
function createCalendarEvent(
  component: ICalEvent,
  startDate: Date,
  calendarId: string,
  calendarName: string,
  calendarColor: string,
  eventId: string
): CalendarEvent {
  return {
    id: eventId,
    title: component.summary || 'Untitled Event',
    description: component.description || undefined,
    dueDate: startDate,
    type: 'external',
    externalCalendarId: calendarId,
    externalCalendarName: calendarName,
    externalCalendarColor: calendarColor,
    isExternal: true,
    completed: false,
    // External events don't have HamFlow-specific fields
    priority: undefined,
    labels: [],
    subtasks: []
  };
}

/**
 * Validate an iCal URL by attempting to fetch and parse it
 */
export async function validateIcalUrl(url: string): Promise<{ valid: boolean; error?: string }> {
  try {
    // Basic URL validation
    const urlObj = new URL(url);
    if (!['http:', 'https:'].includes(urlObj.protocol)) {
      return {
        valid: false,
        error: 'URL must use HTTP or HTTPS protocol'
      };
    }

    // Try to fetch and parse
    await fetchAndParseIcal(url);

    return { valid: true };
  } catch (error) {
    logger.error(error, 'iCal URL validation failed');
    return {
      valid: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}
