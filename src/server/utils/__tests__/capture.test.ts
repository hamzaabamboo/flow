import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  announceCapturedTask,
  captureTaskValues,
  decodeCaptureDetails,
  encodeCaptureDetails,
  parseCaptureDate,
  splitCaptureText
} from '../capture';
import type { Database } from '../../db';
import type { TaskRow } from '../../services/task-recurrence';

const mockSyncReminders = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock('../../services/task-completion', () => ({ syncTaskReminders: mockSyncReminders }));
vi.mock('../board-activity', () => ({ touchBoards: vi.fn() }));

describe('parseCaptureDate on a UTC server', () => {
  const originalTimezone = process.env.TZ;

  beforeAll(() => {
    process.env.TZ = 'UTC';
  });

  afterAll(() => {
    process.env.TZ = originalTimezone;
  });

  it.each([
    ['2026-12-28', '2026-12-27T15:00:00.000Z'],
    ['2026-12-28T15:00:00', '2026-12-28T06:00:00.000Z'],
    ['2026-12-28T15:00:00+09:00', '2026-12-28T06:00:00.000Z'],
    ['2026-12-28T06:00:00Z', '2026-12-28T06:00:00.000Z']
  ])('should read %s as Japan time unless it carries an offset', (value, expected) => {
    expect(parseCaptureDate(value)?.toISOString()).toBe(expected);
  });

  it.each(['someday', '', null, undefined])('should ignore %s', (value) => {
    expect(parseCaptureDate(value)).toBeNull();
  });
});

describe('capture details', () => {
  it('should survive a round trip through the inbox description', () => {
    const details = {
      priority: 'high',
      deadline: '2026-12-28',
      labels: ['a'],
      link: 'https://x.dev'
    };
    const extra = { title: 'Ignored', ...details };
    const description = encodeCaptureDetails(extra);

    expect(decodeCaptureDetails({ title: 'Task', description })).toEqual(details);
  });

  it('should store a lone description as plain text', () => {
    expect(encodeCaptureDetails({ description: 'Just a note', labels: [] })).toBe('Just a note');
  });

  it('should leave ordinary text and foreign JSON untouched', () => {
    expect(decodeCaptureDetails({ title: 'A', description: 'plain' })).toEqual({
      description: 'plain'
    });
    expect(decodeCaptureDetails({ title: 'A', description: '{"foo":1}' })).toEqual({
      description: '{"foo":1}'
    });
  });

  it('should drop a description that repeats the title', () => {
    expect(decodeCaptureDetails({ title: 'Buy milk', description: 'Buy milk' })).toEqual({});
  });

  it('should keep a task when the deadline is unreadable', () => {
    expect(captureTaskValues({ deadline: 'soon' }).dueDate).toBeNull();
  });
});

describe('announceCapturedTask', () => {
  it.each([
    ['a time', '2026-12-28T06:00:00Z', 1],
    ['only a date', '2026-12-27T15:00:00Z', 0]
  ])('should set reminders for a task with %s', async (_, dueDate, reminders) => {
    mockSyncReminders.mockClear();
    const task = { id: 't1', columnId: 'c1', userId: 'u1', dueDate: new Date(dueDate) };

    await announceCapturedTask({} as Database, task as TaskRow);

    expect(mockSyncReminders).toHaveBeenCalledTimes(reminders);
  });
});

describe('splitCaptureText', () => {
  it('should keep short text as the title', () => {
    expect(splitCaptureText(' Buy milk ')).toEqual({ title: 'Buy milk' });
  });

  it.each([
    ['Release notes https://x.dev/a', 'Release notes', 'https://x.dev/a'],
    ['https://x.dev/a', 'https://x.dev/a', 'https://x.dev/a'],
    ['Quote (Page https://x.dev/a)', 'Quote (Page https://x.dev/a)', 'https://x.dev/a'],
    ['Read https://x.dev/a on Monday', 'Read https://x.dev/a on Monday', 'https://x.dev/a']
  ])('should keep the link of %s', (text, title, link) => {
    expect(splitCaptureText(text)).toEqual({ title, link });
  });

  it('should not guess between several links', () => {
    const text = 'Compare https://x.dev/a and https://x.dev/b';

    expect(splitCaptureText(text)).toEqual({ title: text });
  });

  it('should fit a long line in the title column and keep the full text', () => {
    const text = 'x'.repeat(1200);
    const { title, description } = splitCaptureText(text);

    expect(title).toHaveLength(500);
    expect(description).toBe(text);
  });
});
