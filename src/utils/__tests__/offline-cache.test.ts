import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearOfflineCopies, clearTypedHistory } from '../offline-cache';

describe('clearOfflineCopies', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should delete the stored pages and answers and keep what the user typed', async () => {
    localStorage.setItem('hamflow-chat', '{}');
    localStorage.setItem('commandHistory', '[]');
    localStorage.setItem('theme', 'dark');
    const remove = vi.fn().mockResolvedValue(true);
    vi.stubGlobal('caches', { delete: remove });

    await clearOfflineCopies();

    expect(remove.mock.calls).toEqual([['pages'], ['api-cache']]);
    expect(localStorage.getItem('hamflow-chat')).toBe('{}');

    clearTypedHistory();

    expect(localStorage.getItem('hamflow-chat')).toBeNull();
    expect(localStorage.getItem('commandHistory')).toBeNull();
    expect(localStorage.getItem('theme')).toBe('dark');
  });

  it('should not throw when the browser refuses', async () => {
    vi.stubGlobal('caches', { delete: vi.fn().mockRejectedValue(new Error('SecurityError')) });

    await expect(clearOfflineCopies()).resolves.toBeUndefined();
  });
});
