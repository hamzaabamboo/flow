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
});
