import ical from 'node-ical';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { convertIcalToEvents, fetchAndParseIcal, validateIcalUrl } from '../ical-parser';
import { toJstDateKey } from '../../../shared/utils/timezone';

vi.mock('../public-fetch', () => ({
  fetchPublic: (url: string, init?: RequestInit) => fetch(url, init)
}));

const vevent = (...lines: string[]) => ['BEGIN:VEVENT', ...lines, 'END:VEVENT'].join('\r\n');
const calendar = (...events: string[]) =>
  ['BEGIN:VCALENDAR', 'VERSION:2.0', ...events, 'END:VCALENDAR'].join('\r\n');

const standup = vevent(
  'UID:standup',
  'DTSTART;TZID=Asia/Tokyo:20261201T100000',
  'DTEND;TZID=Asia/Tokyo:20261201T103000',
  'RRULE:FREQ=DAILY',
  'EXDATE;TZID=Asia/Tokyo:20261224T100000',
  'SUMMARY:Standup'
);

const eventsOn = (dateKey: string, ...events: string[]) =>
  convertIcalToEvents(
    ical.parseICS(calendar(...events)) as unknown as Parameters<typeof convertIcalToEvents>[0],
    new Date(`${dateKey}T00:00:00+09:00`),
    new Date(`${dateKey}T23:59:59+09:00`),
    'cal-1',
    'Work',
    'blue'
  ).map((event) => {
    const due = new Date(event.dueDate!);
    const time = new Date(due.getTime() + 9 * 3600000).toISOString().slice(11, 16);
    return `${toJstDateKey(due)} ${time} ${event.title}`;
  });

describe('convertIcalToEvents', () => {
  it('leaves out an occurrence that was cancelled', () => {
    expect(eventsOn('2026-12-23', standup)).toEqual(['2026-12-23 10:00 Standup']);
    expect(eventsOn('2026-12-24', standup)).toEqual([]);
  });

  it('shows a rescheduled occurrence at its new time only', () => {
    const series = vevent(
      'UID:one',
      'DTSTART;TZID=Asia/Tokyo:20261203T110000',
      'DTEND;TZID=Asia/Tokyo:20261203T113000',
      'RRULE:FREQ=WEEKLY;BYDAY=TH',
      'SUMMARY:1on1'
    );
    const moved = vevent(
      'UID:one',
      'RECURRENCE-ID;TZID=Asia/Tokyo:20261224T110000',
      'DTSTART;TZID=Asia/Tokyo:20261225T140000',
      'DTEND;TZID=Asia/Tokyo:20261225T143000',
      'SUMMARY:1on1 moved'
    );
    expect(eventsOn('2026-12-24', series, moved)).toEqual([]);
    expect(eventsOn('2026-12-25', series, moved)).toEqual(['2026-12-25 14:00 1on1 moved']);
    expect(eventsOn('2026-12-31', series, moved)).toEqual(['2026-12-31 11:00 1on1']);
  });

  it('starts all-day events at midnight JST and shows them on every day they cover', () => {
    const trip = vevent(
      'UID:trip',
      'DTSTART;VALUE=DATE:20261223',
      'DTEND;VALUE=DATE:20261226',
      'SUMMARY:Trip'
    );
    expect(eventsOn('2026-12-22', trip)).toEqual([]);
    expect(eventsOn('2026-12-23', trip)).toEqual(['2026-12-23 00:00 Trip']);
    expect(eventsOn('2026-12-25', trip)).toEqual(['2026-12-25 00:00 Trip']);
    expect(eventsOn('2026-12-26', trip)).toEqual([]);
  });

  it('builds only the days in view for an event that never ends', () => {
    const endless = vevent(
      'UID:endless',
      'DTSTART;VALUE=DATE:20200101',
      'DTEND;VALUE=DATE:99991231',
      'SUMMARY:Employed'
    );
    const from = vi.spyOn(Array, 'from');
    expect(eventsOn('2026-12-24', endless)).toEqual(['2026-12-24 00:00 Employed']);
    const longest = Math.max(
      0,
      ...from.mock.calls.map(([source]) => (source as ArrayLike<unknown>)?.length ?? 0)
    );
    from.mockRestore();
    expect(longest).toBeLessThan(10);
  });

  it('keeps a yearly all-day event on its date', () => {
    const birthday = vevent(
      'UID:birthday',
      'DTSTART;VALUE=DATE:20201224',
      'DTEND;VALUE=DATE:20201225',
      'RRULE:FREQ=YEARLY',
      'SUMMARY:Birthday'
    );
    expect(eventsOn('2026-12-24', birthday)).toEqual(['2026-12-24 00:00 Birthday']);
    expect(eventsOn('2026-12-25', birthday)).toEqual([]);
  });

  it('keeps a short event that ends after midnight on its start day', () => {
    const stream = vevent(
      'UID:stream',
      'DTSTART;TZID=Asia/Tokyo:20261224T230000',
      'DTEND;TZID=Asia/Tokyo:20261225T010000',
      'SUMMARY:Stream'
    );
    expect(eventsOn('2026-12-24', stream)).toEqual(['2026-12-24 23:00 Stream']);
    expect(eventsOn('2026-12-25', stream)).toEqual([]);
  });

  it('drops cancelled events', () => {
    const cancelled = vevent(
      'UID:off',
      'DTSTART:20261224T010000Z',
      'DTEND:20261224T020000Z',
      'STATUS:CANCELLED',
      'SUMMARY:Off'
    );
    expect(eventsOn('2026-12-24', cancelled)).toEqual([]);
  });
});

describe('fetchAndParseIcal', () => {
  const respond = (status = 200) => new Response(calendar(standup), { status });

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('keeps the last known events while the feed is failing', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(respond());
    vi.stubGlobal('fetch', fetchMock);
    const url = 'https://example.com/stale.ics';
    const first = await fetchAndParseIcal(url);

    fetchMock.mockRejectedValue(new Error('timeout'));
    vi.advanceTimersByTime(6 * 60 * 1000);
    expect(await fetchAndParseIcal(url)).toBe(first);
    expect(await fetchAndParseIcal(url)).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not wait again for a feed that failed a moment ago', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('timeout'));
    vi.stubGlobal('fetch', fetchMock);
    const url = 'https://example.com/down.ics';

    await expect(fetchAndParseIcal(url)).rejects.toThrow('timeout');
    await expect(fetchAndParseIcal(url)).rejects.toThrow('timeout');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(61 * 1000);
    await expect(fetchAndParseIcal(url)).rejects.toThrow('timeout');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('refuses a calendar that is too large to hold in memory', async () => {
    const megabyte = new Uint8Array(1024 * 1024);
    let sent = 0;
    const endless = new ReadableStream({
      pull: (controller) => {
        sent += 1;
        controller.enqueue(megabyte);
      }
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(endless)));
    await expect(fetchAndParseIcal('https://example.test/endless.ics')).rejects.toThrow('10 MB');
    expect(sent).toBeLessThan(14);
  });

  it('accepts a webcal link', async () => {
    const fetchMock = vi.fn().mockResolvedValue(respond());
    vi.stubGlobal('fetch', fetchMock);

    expect(await validateIcalUrl('webcal://example.com/cal.ics')).toEqual({ valid: true });
    expect(fetchMock.mock.calls[0][0]).toBe('https://example.com/cal.ics');
    expect(await validateIcalUrl('ftp://example.com/cal.ics')).toMatchObject({ valid: false });
  });
});
