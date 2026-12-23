import { lookup } from 'node:dns/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { asMock } from '../../../test/mocks/api';
import { fetchPublic, isPublicAddress } from '../public-fetch';

vi.mock('node:dns/promises', () => {
  const resolver = vi.fn();
  return { lookup: resolver, default: { lookup: resolver } };
});

const names: Record<string, string[]> = {
  'calendar.example': ['8.8.8.8'],
  'other.example': ['1.1.1.1'],
  'internal.example': ['172.18.0.4'],
  'mixed.example': ['8.8.8.8', '127.0.0.1'],
  'six.example': ['2606:4700::1']
};

const answer = (status: number, location?: string) => ({
  status,
  headers: new Headers(location ? { location } : {})
});

const REFUSED = 'not reachable from the public internet';

describe('fetchPublic', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(answer(200));
    vi.stubGlobal('fetch', fetchMock);
    asMock(lookup).mockImplementation(async (host: string) => {
      if (!names[host]) throw new Error(`ENOTFOUND ${host}`);
      return names[host].map((address) => ({ address }));
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it.each([
    '0.0.0.0',
    '10.1.2.3',
    '100.100.1.1',
    '127.0.0.1',
    '169.254.169.254',
    '172.17.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '224.0.0.1',
    '255.255.255.255',
    '::',
    '::1',
    '::ffff:127.0.0.1',
    '64:ff9b::a9fe:a9fe',
    '2002:7f00:1::',
    'fd00::1',
    'fe80::1'
  ])('treats %s as not public', (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it.each(['8.8.8.8', '172.15.0.1', '172.32.0.1', '100.63.0.1', '2606:4700::1'])(
    'treats %s as public',
    (address) => {
      expect(isPublicAddress(address)).toBe(true);
    }
  );

  it('connects to the checked address and keeps the name', async () => {
    await fetchPublic('https://calendar.example/feed.ics?key=1');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://8.8.8.8/feed.ics?key=1');
    expect(init.headers.get('Host')).toBe('calendar.example');
    expect(init).toMatchObject({ redirect: 'manual', keepalive: false });
  });

  it('supports IPv6 and ports', async () => {
    await fetchPublic('http://six.example:8080/');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://[2606:4700::1]:8080/');
    expect(init.headers.get('Host')).toBe('six.example:8080');
  });

  it.each([
    'http://internal.example/',
    'http://mixed.example/',
    'http://unknown.example/',
    'http://127.0.0.1:5432/',
    'http://2130706433/',
    'http://0x7f.1/',
    'http://169.254.169.254/latest/meta-data',
    'http://[::1]/',
    'http://[::ffff:10.0.0.1]/',
    'file:///etc/passwd'
  ])('refuses %s without connecting', async (url) => {
    await expect(fetchPublic(url)).rejects.toThrow(REFUSED);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(['http://internal.example/', 'http://169.254.169.254/', 'file:///etc/passwd'])(
    'refuses a redirect to %s',
    async (location) => {
      fetchMock.mockResolvedValueOnce(answer(302, location));

      await expect(fetchPublic('https://calendar.example/')).rejects.toThrow(REFUSED);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    }
  );

  it('follows a public redirect without passing the key to another host', async () => {
    fetchMock.mockResolvedValueOnce(answer(307, '/moved'));
    fetchMock.mockResolvedValueOnce(answer(302, 'https://other.example/final'));

    await fetchPublic('https://calendar.example/api', {
      method: 'POST',
      body: '{}',
      headers: { Authorization: 'Bearer key' }
    });

    const sent = fetchMock.mock.calls.map(([url, init]) => [url, init.method, init.body]);
    expect(sent).toEqual([
      ['https://8.8.8.8/api', 'POST', '{}'],
      ['https://8.8.8.8/moved', 'POST', '{}'],
      ['https://1.1.1.1/final', 'GET', undefined]
    ]);
    expect(fetchMock.mock.calls[2][1].headers.has('Authorization')).toBe(false);
  });

  it('stops after five redirects', async () => {
    fetchMock.mockResolvedValue(answer(302, 'https://calendar.example/again'));

    await expect(fetchPublic('https://calendar.example/')).rejects.toThrow('too often');
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });

  it('reaches a private host only when it is on the allow-list', async () => {
    vi.stubEnv('OUTBOUND_ALLOWED_HOSTS', ' Internal.example , ');

    expect((await fetchPublic('http://internal.example/')).status).toBe(200);
    await expect(fetchPublic('http://10.0.0.1/')).rejects.toThrow(REFUSED);
  });
});
