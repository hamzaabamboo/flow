import { Elysia } from 'elysia';
import { db as database } from '../db';
import { logger } from '../logger';
import { readSessionUser, sessionJwt } from './session';

const PING_INTERVAL_MS = 30_000;

const hostOf = (url?: string) => (url && URL.canParse(url) ? new URL(url).host : null);

export function isTrustedOrigin(origin: string | null, requestUrl: string): boolean {
  if (!origin) return true;

  const host = hostOf(origin);
  const publicUrls = [requestUrl, process.env.FRONTEND_URL, process.env.OIDC_REDIRECT_URI];

  return host !== null && publicUrls.some((url) => hostOf(url) === host);
}

export const socketAuth = new Elysia({ name: 'socket-auth' })
  .decorate('db', database)
  .use(sessionJwt())
  .resolve({ as: 'scoped' }, async ({ cookie, jwt, db, request, status }) => {
    if (!isTrustedOrigin(request.headers.get('origin'), request.url)) {
      return status(403, { error: 'Origin not allowed' });
    }

    const socketUser = await readSessionUser(cookie.auth?.value, jwt, db);

    return socketUser ? { socketUser } : status(401, { error: 'Authentication required' });
  });

export const socketRoutes = new Elysia({ name: 'live-socket' }).use(socketAuth).ws('/ws', {
  open(ws) {
    const { id } = ws.data.socketUser;

    ws.subscribe(`user:${id}`);
    logger.info(`WebSocket client connected (user: ${id})`);

    const pingInterval = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.ping();
      } else {
        clearInterval(pingInterval);
      }
    }, PING_INTERVAL_MS);
  },
  close(_ws, code, reason) {
    logger.info(`WebSocket client disconnected (code: ${code}, reason: ${reason})`);
  }
});
