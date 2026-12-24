import { useAuthStore, getStoredAccessToken } from '@/store/authStore';
import type { App } from '../../../../src/server/app';
import { treaty } from '@elysiajs/eden';

const DEFAULT_API_URL = __DEV__ ? 'http://localhost:3000' : 'https://flow.ham-san.net';

export const API_URL = process.env.EXPO_PUBLIC_API_URL || DEFAULT_API_URL;

export const handle401 = async () => {
  await useAuthStore.getState().logout();
};

const authorizedFetch = async (url: RequestInfo | URL, init?: RequestInit) => {
  const headers = new Headers(init?.headers);
  const token = await getStoredAccessToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return fetch(url, { ...init, headers });
};

const customFetch = async (url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const response = await authorizedFetch(url, init);
  if (response.status !== 401) return response;

  const result = await useAuthStore.getState().refreshAccessToken();
  if (result === 'unreachable') throw new Error('Could not reach the sign-in server');
  return result === 'refreshed' ? authorizedFetch(url, init) : response;
};

export const api = treaty<App>(API_URL, {
  fetcher: customFetch as typeof fetch
});
