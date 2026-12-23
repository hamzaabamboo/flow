export const PAGE_CACHE = 'pages';
export const API_CACHE = 'api-cache';
export const CHAT_KEY = 'hamflow-chat';
export const COMMAND_HISTORY_KEY = 'commandHistory';

export async function clearOfflineCopies(): Promise<void> {
  try {
    [CHAT_KEY, COMMAND_HISTORY_KEY].forEach((key) => localStorage.removeItem(key));
    if (!('caches' in window)) return;

    await Promise.all([PAGE_CACHE, API_CACHE].map((name) => window.caches.delete(name)));
  } catch (error) {
    console.error('Offline copies could not be removed:', error);
  }
}
