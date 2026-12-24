import { treaty } from '@elysiajs/eden';
import type { App } from '../server/app';
import { clearOfflineCopies } from '../utils/offline-cache';

// Get the API URL - in development it's the same origin, in production it should be configured
const API_URL = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';

// Custom fetch wrapper for cookie-based authentication
const customFetch = async (url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  // Ensure credentials are included for cookie-based auth
  const response = await fetch(url, {
    ...init,
    credentials: 'include'
  });

  // If we get a 401, the session is invalid - redirect to login
  if (response.status === 401 && typeof window !== 'undefined') {
    await clearOfflineCopies();

    // Only redirect if we're not already on the login page
    const { pathname, search } = window.location;
    if (!pathname.startsWith('/login')) {
      window.location.href = `/login?returnUrl=${encodeURIComponent(pathname + search)}`;
    }
  }

  return response;
};

// Create and export the type-safe API client
export const api = treaty<App>(API_URL, {
  fetcher: customFetch as typeof fetch,
  // The default parser turns any text that looks like a date into a Date object
  onResponse: (response) =>
    response.ok && response.headers.get('content-type')?.startsWith('application/json')
      ? response.json()
      : undefined
});

export { API_URL };
