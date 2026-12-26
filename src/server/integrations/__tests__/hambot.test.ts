import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Database } from '../../db';
import { HamBotIntegration } from '../hambot';

describe('HamBotIntegration', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    delete process.env.HAMBOT_API_KEY;
    delete process.env.HAMBOT_API_URL;
  });

  it('bounds webhook requests with a ten second timeout', async () => {
    process.env.HAMBOT_API_KEY = 'test-key';
    process.env.HAMBOT_API_URL = 'https://hambot.example.test/webhook';
    const controller = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal);
    const fetch = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetch);

    const hambot = new HamBotIntegration({} as Database);
    await hambot.send('hello');

    expect(timeout).toHaveBeenCalledWith(10_000);
    expect(fetch).toHaveBeenCalledWith(
      'https://hambot.example.test/webhook',
      expect.objectContaining({ signal: controller.signal })
    );
  });

  it('fits a long message in the inbox title and keeps the full text', async () => {
    const values = vi.fn().mockResolvedValue([]);
    const hambot = new HamBotIntegration({ insert: () => ({ values }) } as unknown as Database);
    const text = 'x'.repeat(1200);

    await hambot.receiveMessage({ id: 'm1', text, from: 'ham', timestamp: 'now' }, 'user-1');

    const [item] = values.mock.calls[0];
    expect(item.title).toHaveLength(500);
    expect(item.description).toBe(`${text}\n\nFrom: ham at now`);
  });
});
