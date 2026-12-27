import { createHash } from 'crypto';
import { Elysia } from 'elysia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  externalCalendars,
  habits,
  subtasks,
  taskCompletions,
  taskRecurrenceExceptions,
  tasks
} from '../../../../drizzle/schema';
import type { CalendarEvent } from '../../../shared/types/calendar';

const { tables, rescheduleItems } = vi.hoisted(() => ({
  tables: new Map<unknown, unknown[]>(),
  rescheduleItems: vi.fn()
}));

vi.mock('../../db', () => {
  const select = () => {
    let rows: unknown[] = [];
    const builder = {
      from: (table: unknown) => {
        rows = tables.get(table) ?? [];
        return builder;
      },
      leftJoin: () => builder,
      where: () => builder,
      orderBy: () => builder,
      // oxlint-disable-next-line unicorn/no-thenable
      then: (resolve: (value: unknown[]) => void) => Promise.resolve(rows).then(resolve)
    };
    return builder;
  };
  return { db: { select } };
});

vi.mock('../../auth/withAuth', () => ({
  withAuth: () => (app: Elysia) =>
    app
      .decorate('user', { id: 'user-1', email: 'test@example.com' })
      .derive(() => ({ user: { id: 'user-1', email: 'test@example.com' } }))
}));

vi.mock('../../utils/ical-parser', () => ({
  fetchAndParseIcal: vi.fn(),
  convertIcalToEvents: vi.fn()
}));

vi.mock('../../services/reschedule', () => ({ rescheduleItems }));

process.env.CALENDAR_SECRET = 'test-secret';

import { calendarRoutes, publicCalendarRoutes } from '../calendar';
import { createCalendarFeedToken } from '../../utils/calendar-feed-token';
import { convertIcalToEvents, fetchAndParseIcal } from '../../utils/ical-parser';

const token = createCalendarFeedToken('user-1');
const app = new Elysia().use(publicCalendarRoutes).use(calendarRoutes);
const request = (path: string, init?: RequestInit) =>
  app.handle(new Request(`http://localhost${path}`, init));

const seconds = (value: string) => Math.floor(Date.parse(value) / 1000);
const eventsFor = async (date: string, flags = '') => {
  const start = seconds(`${date}T00:00:00+09:00`);
  const end = seconds(`${date}T23:59:59+09:00`);
  const response = await request(`/calendar/events?start=${start}&end=${end}${flags}`);
  expect(response.status).toBe(200);
  return (await response.json()) as CalendarEvent[];
};
const summarize = (events: CalendarEvent[]) =>
  events.map(
    (event) => `${event.id} ${event.instanceDate ?? '-'} ${event.completed ? 'done' : 'open'}`
  );

const task = (id: string, dueDate: string | null, extra: Record<string, unknown> = {}) => ({
  id,
  title: id,
  userId: 'user-1',
  columnName: 'To Do',
  space: 'personal',
  dueDate: dueDate && new Date(dueDate),
  ...extra
});

describe('calendar routes', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-24T10:00:00+09:00'), toFake: ['Date'] });
    tables.clear();
    vi.mocked(fetchAndParseIcal).mockReset().mockResolvedValue({});
    vi.mocked(convertIcalToEvents).mockReset().mockReturnValue([]);
    rescheduleItems.mockReset().mockResolvedValue(1);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('GET /calendar/events', () => {
    it('returns the tasks of the day sorted by time', async () => {
      tables.set(tasks, [
        task('late', '2026-12-24T18:00:00+09:00'),
        task('early', '2026-12-24T09:00:00+09:00')
      ]);
      expect(summarize(await eventsFor('2026-12-24'))).toEqual(['early - open', 'late - open']);
    });

    it('attaches subtasks to their task', async () => {
      tables.set(tasks, [task('t1', '2026-12-24T18:00:00+09:00')]);
      tables.set(subtasks, [
        { id: 's1', taskId: 't1', title: 'Pack', completed: null, order: 0 },
        { id: 's2', taskId: 'other', title: 'Other', completed: true, order: 0 }
      ]);
      const [event] = await eventsFor('2026-12-24');
      expect(event.subtasks).toMatchObject([{ id: 's1', completed: false }]);
    });

    it('dates tomorrow-morning tasks by their due date, not by the UTC day', async () => {
      tables.set(tasks, [task('tomorrow', '2026-12-25T00:00:00+09:00')]);
      const [event] = await eventsFor('2026-12-24', '&includeUpcoming=true');
      expect(event.id).toBe('tomorrow');
      expect(event.instanceDate).toBeUndefined();
      expect(event.dueDate).toBe('2026-12-24T15:00:00.000Z');
    });

    it('leaves completed tasks out of overdue and upcoming', async () => {
      tables.set(tasks, [
        task('past-done', '2026-12-20T09:00:00+09:00', { columnName: 'Completed' }),
        task('future-done', '2026-12-26T09:00:00+09:00', { columnName: 'Done' }),
        task('past-open', '2026-12-20T09:00:00+09:00')
      ]);
      const events = await eventsFor('2026-12-24', '&includeOverdue=true&includeUpcoming=true');
      expect(summarize(events)).toEqual(['past-open - open']);
    });

    it('does not call a task overdue before its day has passed', async () => {
      tables.set(tasks, [
        task('yesterday', '2026-12-23T20:00:00+09:00'),
        task('live-on-the-28th', '2026-12-28T18:00:00+09:00')
      ]);
      const events = await eventsFor('2026-12-31', '&includeOverdue=true');
      expect(summarize(events)).toEqual(['yesterday - open']);
    });

    it('includes tasks without a date on request', async () => {
      tables.set(tasks, [task('someday', null)]);
      expect(summarize(await eventsFor('2026-12-24', '&includeNoDueDate=true'))).toEqual([
        'someday - open'
      ]);
    });

    it('caps missed instances of one series at the three latest', async () => {
      tables.set(tasks, [
        task('daily', '2026-12-01T09:00:00+09:00', { recurringPattern: 'daily' })
      ]);
      tables.set(taskCompletions, [{ taskId: 'daily', completedDate: '2026-12-22' }]);
      const events = await eventsFor('2026-12-24', '&includeOverdue=true');
      expect(summarize(events)).toEqual([
        'daily 2026-12-20 open',
        'daily 2026-12-21 open',
        'daily 2026-12-23 open',
        'daily 2026-12-24 open'
      ]);
    });

    it('offers the next open instance when the upcoming one is already done', async () => {
      tables.set(tasks, [
        task('rent', '2026-12-18T09:00:00+09:00', { recurringPattern: 'weekly' })
      ]);
      tables.set(taskCompletions, [{ taskId: 'rent', completedDate: '2026-12-25' }]);
      expect(summarize(await eventsFor('2026-12-24', '&includeUpcoming=true'))).toEqual([
        'rent 2027-01-01 open'
      ]);
    });

    it('still lists the next regular date after one date was moved', async () => {
      tables.set(tasks, [
        task('review', '2026-12-10T09:00:00+09:00', { recurringPattern: 'weekly' })
      ]);
      tables.set(taskRecurrenceExceptions, [
        {
          taskId: 'review',
          instanceDate: '2026-12-24',
          kind: 'move',
          movedTo: new Date('2026-12-26T09:00:00+09:00')
        }
      ]);
      expect(summarize(await eventsFor('2026-12-24', '&includeUpcoming=true'))).toEqual([
        'review 2026-12-24 open',
        'review 2026-12-31 open'
      ]);
    });

    it('shows a moved instance as done once its original date is completed', async () => {
      tables.set(tasks, [
        task('radio', '2026-12-01T18:00:00+09:00', { recurringPattern: 'weekly' })
      ]);
      tables.set(taskRecurrenceExceptions, [
        {
          taskId: 'radio',
          instanceDate: '2026-12-15',
          kind: 'move',
          movedTo: new Date('2026-12-24T18:00:00+09:00')
        }
      ]);
      tables.set(taskCompletions, [{ taskId: 'radio', completedDate: '2026-12-15' }]);
      expect(summarize(await eventsFor('2026-12-24'))).toEqual(['radio 2026-12-15 done']);
    });

    it('adds external events and survives a failing calendar', async () => {
      tables.set(externalCalendars, [
        { id: 'ok', name: 'Work', icalUrl: 'https://example.com/ok.ics', color: 'blue' },
        { id: 'bad', name: 'Broken', icalUrl: 'https://example.com/bad.ics', color: 'red' }
      ]);
      vi.mocked(fetchAndParseIcal).mockImplementation(async (url) => {
        if (url.includes('bad')) throw new Error('Network Fail');
        return {};
      });
      vi.mocked(convertIcalToEvents).mockReturnValue([
        { id: 'meet', title: 'Meeting', type: 'external', dueDate: new Date() }
      ]);
      expect((await eventsFor('2026-12-24')).map((event) => event.title)).toEqual(['Meeting']);
    });
  });

  describe('POST /calendar/reschedule', () => {
    const post = (body: unknown) =>
      request('/calendar/reschedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
    const item = {
      taskId: '032def85-bdcf-441a-b19f-fc5225bade55',
      instanceDate: '2026-12-21',
      dueDate: '2026-12-24T14:59:59.000Z'
    };

    it('passes the items on for the signed-in user', async () => {
      const response = await post({ items: [item], mergeMissed: false, joinTargetDay: true });
      expect(await response.json()).toEqual({ success: true, moved: 1 });
      expect(rescheduleItems).toHaveBeenCalledWith(
        expect.anything(),
        'user-1',
        [item],
        false,
        true
      );
    });

    it('rejects a date it cannot read', async () => {
      const response = await post({ items: [{ ...item, dueDate: 'soon' }] });
      expect(response.status).toBe(400);
      expect(rescheduleItems).not.toHaveBeenCalled();
    });
  });

  describe('iCal feed', () => {
    const feed = async () => {
      const response = await request(`/api/calendar/ical/user-1/${token}`);
      expect(response.status).toBe(200);
      return (await response.text()).replaceAll('\r\n ', '');
    };

    it('rejects a wrong token', async () => {
      expect((await request('/api/calendar/ical/user-1/bad-token')).status).toBe(401);
    });

    it('returns the subscription URL', async () => {
      const data = await (await request('/calendar/feed-url')).json();
      expect(data.url).toContain(`/api/calendar/ical/user-1/${token}`);
    });

    describe('address', () => {
      const legacyToken = (secret: string) =>
        createHash('sha256').update(`user-1-${secret}`).digest('hex');
      const feedStatus = async (feedToken: string) =>
        (await request(`/api/calendar/ical/user-1/${feedToken}`)).status;

      afterEach(() => {
        vi.unstubAllEnvs();
      });

      it('refuses the addresses of the old formula', async () => {
        expect(await feedStatus(legacyToken('test-secret'))).toBe(401);
        vi.stubEnv('CALENDAR_SECRET', '');
        vi.stubEnv('JWT_SECRET', 'session-secret');
        expect(await feedStatus(legacyToken('hamflow-calendar'))).toBe(401);
        expect(await feedStatus(legacyToken('session-secret'))).toBe(401);
      });

      it('uses the session secret when the calendar has none', async () => {
        vi.stubEnv('CALENDAR_SECRET', '');
        vi.stubEnv('JWT_SECRET', 'session-secret');
        vi.stubEnv('BASE_URL', 'https://hamflow.test');
        const { url } = await (await request('/calendar/feed-url')).json();
        expect(url).not.toContain(token);
        expect((await request(new URL(url).pathname)).status).toBe(200);
      });

      it('refuses the address of another user', async () => {
        expect((await request(`/api/calendar/ical/user-2/${token}`)).status).toBe(401);
      });

      it('offers and accepts no address without any secret', async () => {
        vi.stubEnv('CALENDAR_SECRET', '');
        vi.stubEnv('JWT_SECRET', '');
        expect((await request('/calendar/feed-url')).status).toBe(503);
        expect(await feedStatus(token!)).toBe(401);
        expect(await feedStatus('null')).toBe(401);
      });
    });

    it('writes timed tasks in JST with a timezone definition', async () => {
      tables.set(tasks, [task('t1', '2026-12-24T18:00:00+09:00')]);
      const text = await feed();
      expect(text).toContain('SUMMARY:[personal] t1');
      expect(text).toContain('BEGIN:VTIMEZONE\r\nTZID:Asia/Tokyo');
      expect(text).toContain('DTSTART;TZID=Asia/Tokyo:20261224T180000');
      expect(text).toContain('DTEND;TZID=Asia/Tokyo:20261224T190000');
    });

    it('writes JST midnight deadlines as all-day events', async () => {
      tables.set(tasks, [task('deadline', '2026-03-10T00:00:00+09:00')]);
      const text = await feed();
      expect(text).toContain('DTSTART;VALUE=DATE:20260310');
      expect(text).toContain('DTEND;VALUE=DATE:20260311');
    });

    it('cancels completed and declined tasks', async () => {
      const due = '2026-12-24T18:00:00+09:00';
      tables.set(tasks, [task('done', due, { columnName: 'Completed' })]);
      expect(await feed()).toContain('STATUS:CANCELLED');
      tables.set(tasks, [task('declined', due, { labels: ['event', 'status:not_going'] })]);
      expect(await feed()).toContain('STATUS:CANCELLED');
      tables.set(tasks, [task('going', due, { labels: ['event', 'status:secured'] })]);
      expect(await feed()).toContain('STATUS:CONFIRMED');
    });

    it.each([
      ['daily', '2026-12-24', 'RRULE:FREQ=DAILY'],
      ['weekly', '2026-12-24', 'RRULE:FREQ=WEEKLY'],
      ['biweekly', '2026-12-24', 'RRULE:FREQ=WEEKLY;INTERVAL=2'],
      ['monthly', '2026-12-24', 'RRULE:FREQ=MONTHLY'],
      ['monthly', '2026-10-31', 'RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1'],
      ['end_of_month', '2026-12-31', 'RRULE:FREQ=MONTHLY;BYMONTHDAY=-1'],
      ['yearly', '2026-12-24', 'RRULE:FREQ=YEARLY']
    ])('repeats %s tasks from %s', async (recurringPattern, date, rule) => {
      tables.set(tasks, [task('series', `${date}T08:00:00+09:00`, { recurringPattern })]);
      const text = await feed();
      expect(text).toContain(`DTSTART;TZID=Asia/Tokyo:${date.replaceAll('-', '')}T080000`);
      expect(text).toContain(`${rule}\r\n`);
    });

    it('ends a series after its last JST day', async () => {
      tables.set(tasks, [
        task('series', '2026-12-01T18:00:00+09:00', {
          recurringPattern: 'weekly',
          recurringEndDate: new Date('2026-12-22T23:59:59+09:00')
        })
      ]);
      expect(await feed()).toContain('RRULE:FREQ=WEEKLY;UNTIL=20261222T145959Z');
    });

    it('replaces skipped, moved and renamed instances', async () => {
      tables.set(tasks, [
        task('radio', '2026-12-01T18:00:00+09:00', { recurringPattern: 'weekly' })
      ]);
      tables.set(taskRecurrenceExceptions, [
        { taskId: 'radio', instanceDate: '2026-12-08', kind: 'skip' },
        {
          taskId: 'radio',
          instanceDate: '2026-12-29',
          kind: 'move',
          movedTo: new Date('2026-12-31T18:00:00+09:00')
        },
        {
          taskId: 'radio',
          instanceDate: '2026-12-22',
          kind: 'override',
          titleOverride: 'Radio with a guest'
        }
      ]);
      const text = await feed();
      expect(text).toContain(
        'EXDATE;TZID=Asia/Tokyo:20261208T180000,20261229T180000,20261222T180000'
      );
      expect(text).toContain('DTSTART;TZID=Asia/Tokyo:20261231T180000');
      expect(text).toContain('SUMMARY:[personal] Radio with a guest');
      expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(3);
    });

    it('repeats an early weekly habit on its own weekday', async () => {
      tables.set(habits, [
        {
          id: 'h1',
          name: 'Run',
          frequency: 'weekly',
          targetDays: [1],
          reminderTime: '07:00',
          createdAt: new Date('2026-12-24T10:00:00+09:00')
        }
      ]);
      const text = await feed();
      expect(text).toContain('DTSTART;TZID=Asia/Tokyo:20261228T070000');
      expect(text).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO');
      expect(text).toContain('date=2026-12-28');
    });
  });
});
