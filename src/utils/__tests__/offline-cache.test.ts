import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearOfflineCopies } from '../offline-cache';

describe('clearOfflineCopies', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should delete the stored pages and answers', async () => {
    const remove = vi.fn().mockResolvedValue(true);
    vi.stubGlobal('caches', { delete: remove });

    await clearOfflineCopies();

    expect(remove.mock.calls).toEqual([['pages'], ['api-cache']]);
  });

  it('should not throw when the browser refuses', async () => {
    vi.stubGlobal('caches', { delete: vi.fn().mockRejectedValue(new Error('SecurityError')) });

    await expect(clearOfflineCopies()).resolves.toBeUndefined();
  });
});
