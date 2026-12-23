import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  captureTaskValues,
  decodeCaptureDetails,
  encodeCaptureDetails,
  parseCaptureDate,
  splitCaptureText
} from '../capture';

vi.mock('../../services/reminder-sync', () => ({ ReminderSyncService: vi.fn() }));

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
    const description = encodeCaptureDetails({ title: 'Ignored', ...details });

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

describe('splitCaptureText', () => {
  it('should keep short text as the title', () => {
    expect(splitCaptureText(' Buy milk ')).toEqual({ title: 'Buy milk' });
  });

  it('should fit a long line in the title column and keep the full text', () => {
    const text = 'x'.repeat(1200);
    const { title, description } = splitCaptureText(text);

    expect(title).toHaveLength(500);
    expect(description).toBe(text);
  });
});
