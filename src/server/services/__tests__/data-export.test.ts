import { describe, expect, it } from 'vitest';
import type { Database } from '../../db';
import { users } from '../../../../drizzle/schema';
import { exportUserData } from '../data-export';

const createDb = (settings: unknown) => ({
  select: () => {
    let rows: unknown[] = [];
    const builder = {
      from: (table: unknown) => {
        rows = table === users ? [{ settings }] : [];
        return builder;
      },
      innerJoin: () => builder,
      where: () => Promise.resolve(rows)
    };
    return builder;
  }
});

const exportWith = (settings: unknown) =>
  exportUserData(createDb(settings) as unknown as Database, 'user-1');

describe('exportUserData', () => {
  it('should export the settings without any secret', async () => {
    const { settings } = await exportWith({
      morningSummaryEnabled: true,
      eveningSummaryEnabled: false,
      summarySpaces: ['work'],
      outlineApiUrl: 'https://name:secret-1@notes.example.com/api?token=secret-2',
      outlineApiKey: 'secret-3',
      outlineCollectionId: 'collection',
      laterToken: 'secret-4'
    });

    expect(settings).toEqual({
      morningSummaryEnabled: true,
      eveningSummaryEnabled: false,
      summarySpaces: ['work'],
      outlineApiUrl: 'https://notes.example.com/api',
      outlineCollectionId: 'collection'
    });
    expect(JSON.stringify(settings)).not.toContain('secret');
  });

  it('should work for a user without settings', async () => {
    expect(JSON.stringify((await exportWith(null)).settings)).toBe('{}');
  });
});
