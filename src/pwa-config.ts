import { VitePWA, type VitePWAOptions } from 'vite-plugin-pwa';
import { API_CACHE, PAGE_CACHE } from './utils/offline-cache';

const DAY_SECONDS = 60 * 60 * 24;

// Only pages: an old answer about a task could be edited and saved over the current one
const PAGE_TIMEOUT = { networkTimeoutSeconds: 10 };

const readableOffline = (cacheName: string, maxEntries: number) => ({
  cacheName,
  expiration: { maxEntries, maxAgeSeconds: DAY_SECONDS },
  cacheableResponse: { statuses: [200] }
});

export const workboxOptions: VitePWAOptions['workbox'] = {
  globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
  navigateFallback: null,
  importScripts: ['notification-click.js'],
  runtimeCaching: [
    {
      urlPattern: ({ request, url }) =>
        request.mode === 'navigate' && !url.pathname.startsWith('/api/'),
      handler: 'NetworkFirst',
      options: { ...readableOffline(PAGE_CACHE, 30), ...PAGE_TIMEOUT }
    },
    {
      urlPattern: /\/index\.pageContext\.json/,
      handler: 'NetworkFirst',
      options: { ...readableOffline(PAGE_CACHE, 30), ...PAGE_TIMEOUT }
    },
    {
      urlPattern:
        /\/api\/(auth\/me|boards|calendar\/events|habits|inbox|reminders|stats\/badges|tasks)(\/|\?|$)/,
      handler: 'NetworkFirst',
      options: readableOffline(API_CACHE, 100)
    }
  ]
};

export const pwaPlugin = VitePWA({
  registerType: 'autoUpdate',
  injectRegister: false,
  devOptions: {
    enabled: false
  },
  workbox: workboxOptions,
  manifest: {
    start_url: '/',
    scope: '/',
    name: 'HamFlow - Personal Productivity Hub',
    short_name: 'HamFlow',
    description:
      'Personalized productivity hub with task management, calendar, AI commands, and habit tracking',
    theme_color: '#3b82f6',
    icons: [
      {
        src: 'pwa-64x64.png',
        sizes: '64x64',
        type: 'image/png'
      },
      {
        src: 'pwa-192x192.png',
        sizes: '192x192',
        type: 'image/png'
      },
      {
        src: 'pwa-512x512.png',
        sizes: '512x512',
        type: 'image/png'
      },
      {
        src: 'maskable-icon-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable'
      }
    ]
  }
});
