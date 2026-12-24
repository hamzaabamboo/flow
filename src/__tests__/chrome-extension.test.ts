import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

interface QueueItem {
  id: string;
  path: string;
  body: Record<string, unknown>;
  refused?: string;
}

interface ExtensionApi {
  newItem: (path: string, body: Record<string, unknown>) => QueueItem;
  send: (item: QueueItem) => Promise<unknown>;
  keep: (item: QueueItem, error: unknown) => Promise<void>;
  discard: (id: string) => Promise<void>;
  unsent: () => Promise<QueueItem[]>;
  resend: () => Promise<{ sent: number; left: number }>;
}

const FOLDER = '../../packages/chrome-extension';
const api = await vi.importActual<ExtensionApi>(`${FOLDER}/api.js`);
const offline = new Error('offline');

let stored: Record<string, unknown>;
let locks: Map<string, Promise<unknown>>;

const answer = (status: number) => new Response('{}', { status });
const inboxItem = (content: string) => api.newItem('/inbox', { content, space: 'work' });
const contents = async () => (await api.unsent()).map((item) => item.body.content);
const sentBodies = () =>
  vi.mocked(fetch).mock.calls.map(([, init]) => JSON.parse(String(init?.body)));

beforeEach(() => {
  stored = { token: 'test-token' };
  locks = new Map();
  vi.stubGlobal('fetch', vi.fn());
  vi.stubGlobal('chrome', {
    runtime: { openOptionsPage: vi.fn() },
    scripting: { executeScript: vi.fn().mockResolvedValue([{ result: '' }]) },
    tabs: { query: vi.fn().mockResolvedValue([{ id: 1, title: 'Page', url: 'https://a.test/' }]) },
    storage: {
      local: {
        get: async (wanted: string | Record<string, unknown>) => {
          const copy = structuredClone(stored);
          await Promise.resolve();
          return typeof wanted === 'string' ? copy : { ...wanted, ...copy };
        },
        set: async (values: Record<string, unknown>) => {
          await Promise.resolve();
          stored = { ...stored, ...structuredClone(values) };
        }
      }
    }
  });
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      request: (name: string, run: () => Promise<unknown>) => {
        const result = (locks.get(name) ?? Promise.resolve()).then(run);
        locks.set(
          name,
          result.catch(() => undefined)
        );
        return result;
      }
    }
  });
});

describe('Chrome extension queue', () => {
  it('should keep items that are added at the same moment', async () => {
    await Promise.all(['a', 'b', 'c'].map((text) => api.keep(inboxItem(text), offline)));
    expect(await contents()).toEqual(['a', 'b', 'c']);
  });

  it('should keep an item that is added while others are sent again', async () => {
    await api.keep(inboxItem('old'), offline);
    let added: Promise<void> | undefined;
    vi.mocked(fetch).mockImplementation(async () => {
      added = api.keep(inboxItem('new'), offline);
      return answer(200);
    });

    expect((await api.resend()).sent).toBe(1);
    await added;
    expect(await contents()).toEqual(['new']);
  });

  it('should repeat the ID of the first try after a lost answer', async () => {
    const item = inboxItem('page');
    vi.mocked(fetch).mockRejectedValueOnce(new Error('timeout'));
    await api.send(item).catch((error) => api.keep(item, error));
    vi.mocked(fetch).mockResolvedValueOnce(answer(200));
    await api.resend();

    expect(sentBodies().map(({ id }) => id)).toEqual([item.id, item.id]);
    expect(await contents()).toEqual([]);
  });

  it('should send each item once when "Send again" runs twice', async () => {
    await api.keep(inboxItem('page'), offline);
    vi.mocked(fetch).mockImplementation(async () => answer(200));
    await Promise.all([api.resend(), api.resend()]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('should mark only a refused item and let it be discarded', async () => {
    await api.keep(inboxItem('refused'), offline);
    await api.keep(inboxItem('later'), offline);
    vi.mocked(fetch).mockResolvedValueOnce(answer(404)).mockResolvedValueOnce(answer(503));

    expect(await api.resend()).toEqual({ sent: 0, left: 2 });
    const [refused, later] = await api.unsent();
    expect(refused.refused).toContain('404');
    expect(later.refused).toBeUndefined();

    await api.discard(refused.id);
    expect(await contents()).toEqual(['later']);
  });
});

describe('Chrome extension popup', () => {
  it('should list a refused item and remove it with Discard', async () => {
    const item = inboxItem('Old page');
    await api.keep(item, Object.assign(new Error('HamFlow answered 404.'), { refused: true }));
    const page = readFileSync('packages/chrome-extension/popup.html', 'utf8');
    document.body.innerHTML = page.replace(/[\s\S]*<body[^>]*>|<script[\s\S]*/g, '');

    await vi.importActual(`${FOLDER}/popup.js`);

    const button = await vi.waitFor(() => {
      const found = document.querySelector<HTMLButtonElement>('#refused button');
      expect(found).not.toBeNull();
      return found!;
    });
    expect(document.querySelector('#refused')).toHaveTextContent('Old page: HamFlow answered 404.');

    button.click();
    await vi.waitFor(() => expect(document.querySelector('#refused li')).toBeNull());
    expect(document.querySelector<HTMLElement>('#queue')?.hidden).toBe(true);
    expect(await contents()).toEqual([]);
  });
});
