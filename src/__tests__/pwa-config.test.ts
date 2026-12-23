import { existsSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { workboxOptions } from '../pwa-config';
import { API_CACHE, PAGE_CACHE } from '../utils/offline-cache';

const ORIGIN = 'https://hamflow.test';

const optionsFor = (path: string, mode: RequestMode = 'cors') => {
  const url = new URL(path, ORIGIN);
  const rule = workboxOptions?.runtimeCaching?.find(({ urlPattern }) =>
    typeof urlPattern === 'function'
      ? urlPattern({
          url,
          request: { mode } as Request,
          sameOrigin: true
        } as Parameters<typeof urlPattern>[0])
      : new RegExp(urlPattern).test(url.href)
  );
  return rule?.options;
};

const cacheFor = (path: string, mode?: RequestMode) => optionsFor(path, mode)?.cacheName;

describe('offline caching', () => {
  it('should not depend on an index.html, which the app does not build', () => {
    expect(workboxOptions?.navigateFallback).toBeNull();
  });

  it('should open the app when a notification is tapped', () => {
    expect(workboxOptions?.importScripts).toEqual(['notification-click.js']);
    expect(existsSync('public/notification-click.js')).toBe(true);
  });

  it('should keep visited pages', () => {
    expect(cacheFor('/tasks?board=1', 'navigate')).toBe(PAGE_CACHE);
    expect(cacheFor('/agenda/index.pageContext.json')).toBe(PAGE_CACHE);
  });

  it('should show an old page on a slow line, but never old task data', () => {
    expect(optionsFor('/tasks', 'navigate')?.networkTimeoutSeconds).toBe(10);
    expect(optionsFor('/api/tasks/1')?.networkTimeoutSeconds).toBeUndefined();
  });

  it.each([
    '/api/auth/me',
    '/api/tasks',
    '/api/tasks/1',
    '/api/boards?space=work',
    '/api/calendar/events?start=2026-12-24',
    '/api/habits',
    '/api/stats/badges'
  ])('should keep the last answer of %s', (path) => {
    expect(cacheFor(path)).toBe(API_CACHE);
  });

  it.each([
    '/api/auth/login?returnUrl=/',
    '/api/auth/callback?code=1',
    '/api/auth/logout',
    '/api/settings',
    '/api/api-tokens',
    '/api/calendar/feed-url'
  ])('should never store %s', (path) => {
    expect(cacheFor(path)).toBeUndefined();
    expect(cacheFor(path, 'navigate')).toBeUndefined();
  });
});
