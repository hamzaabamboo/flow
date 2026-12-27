import { and, ilike, or, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

const escapeLike = (word: string) => word.replace(/[\\%_]/g, '\\$&');

export const matchesWords = (text: string, fields: AnyPgColumn[]): SQL | undefined =>
  and(
    ...text
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((word) => or(...fields.map((field) => ilike(field, `%${escapeLike(word)}%`))))
  );
