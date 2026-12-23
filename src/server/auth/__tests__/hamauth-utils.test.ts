import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { logger } from '../../logger';
import { validateHamAuthToken, validateHamAuthTokenCached, HAMAUTH_CONFIG } from '../hamauth-utils';

const tokenFrom = (claims: object) =>
  ['header', Buffer.from(JSON.stringify(claims)).toString('base64url'), 'signature'].join('.');

describe('hamauth-utils', () => {
  const mockAccessToken = 'test-token';
  const mockUserInfo = { sub: 'u1', email: 'test@example.com', name: 'Test User' };

  beforeEach(() => {
    vi.clearAllMocks();
    // Ensure config is set
    HAMAUTH_CONFIG.issuer = 'http://auth.example.com';
    HAMAUTH_CONFIG.userInfoEndpoint = 'http://auth.example.com/userinfo';
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('validateHamAuthToken should return userInfo on success', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(mockUserInfo)
    }) as unknown as typeof fetch;

    const result = await validateHamAuthToken(mockAccessToken);
    expect(result).toEqual(mockUserInfo);
  });

  it('validateHamAuthToken should return null if config missing', async () => {
    const originalIssuer = HAMAUTH_CONFIG.issuer;
    HAMAUTH_CONFIG.issuer = '';
    const result = await validateHamAuthToken(mockAccessToken);
    expect(result).toBeNull();
    HAMAUTH_CONFIG.issuer = originalIssuer;
  });

  it('validateHamAuthToken should return null if email missing in response', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ sub: 'u1' }) // No email
    }) as unknown as typeof fetch;

    const result = await validateHamAuthToken(mockAccessToken);
    expect(result).toBeNull();
  });

  it('validateHamAuthTokenCached should cache the result', async () => {
    const token = 'token-cache';
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(mockUserInfo)
    }) as unknown as typeof fetch;

    // First call - should fetch
    const result1 = await validateHamAuthTokenCached(token);
    expect(result1).toEqual(mockUserInfo);
    expect(global.fetch).toHaveBeenCalledTimes(1);

    // Second call - should return cached
    const result2 = await validateHamAuthTokenCached(token);
    expect(result2).toEqual(mockUserInfo);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('validateHamAuthTokenCached should re-fetch after cache expiration', async () => {
    const token = 'token-exp';
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(mockUserInfo)
    }) as unknown as typeof fetch;

    await validateHamAuthTokenCached(token);
    expect(global.fetch).toHaveBeenCalledTimes(1);

    // Advance time by 2 minutes (cache is 1 minute)
    vi.advanceTimersByTime(2 * 60 * 1000);

    await validateHamAuthTokenCached(token);
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  describe('client names', () => {
    const warningsFor = async (token: string, ok = true) => {
      HAMAUTH_CONFIG.clientId = 'web-client';
      global.fetch = vi.fn().mockResolvedValue({
        ok,
        json: () => Promise.resolve(mockUserInfo)
      }) as unknown as typeof fetch;
      const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});

      const user = await validateHamAuthTokenCached(token);
      await validateHamAuthTokenCached(token);
      return { user, clients: warn.mock.calls.map(([details]) => details) };
    };

    it.each(['web-client', 'ham-flow-mobile', 'hermes-hub'])('expects %s', async (azp) => {
      expect(await warningsFor(tokenFrom({ azp }))).toEqual({ user: mockUserInfo, clients: [] });
    });

    it.each([
      [tokenFrom({ azp: 'photo-app' }), 'photo-app'],
      [tokenFrom({}), 'unnamed'],
      ['opaque-token', 'unreadable']
    ])('accepts %s but warns once about %s', async (token, client) => {
      expect(await warningsFor(token)).toEqual({ user: mockUserInfo, clients: [{ client }] });
    });

    it('says nothing about a token that HamAuth refused', async () => {
      const token = tokenFrom({ azp: 'forged-name' });
      expect(await warningsFor(token, false)).toEqual({ user: null, clients: [] });
    });
  });

  it('validateHamAuthTokenCached should remove from cache on failure', async () => {
    const token = 'token-fail';
    // 1. Success first
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve(mockUserInfo)
    }) as unknown as typeof fetch;

    await validateHamAuthTokenCached(token);

    // 2. Failure next (after expiration)
    vi.advanceTimersByTime(2 * 60 * 1000);
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 401
    }) as unknown as typeof fetch;

    const result = await validateHamAuthTokenCached(token);
    expect(result).toBeNull();
  });
});
