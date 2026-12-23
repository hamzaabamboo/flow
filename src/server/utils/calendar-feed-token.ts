import { createHmac, timingSafeEqual } from 'crypto';

export function createCalendarFeedToken(userId: string): string | null {
  const secret = process.env.CALENDAR_SECRET || process.env.JWT_SECRET;
  if (!secret) return null;

  return createHmac('sha256', secret).update(`hamflow-calendar-feed:${userId}`).digest('hex');
}

export function isCalendarFeedToken(userId: string, token: string): boolean {
  const expected = createCalendarFeedToken(userId);
  if (!expected) return false;

  const expectedBytes = Buffer.from(expected);
  const receivedBytes = Buffer.from(token);
  return (
    receivedBytes.length === expectedBytes.length && timingSafeEqual(receivedBytes, expectedBytes)
  );
}
