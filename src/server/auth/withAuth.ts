import { Elysia } from 'elysia';
import { cookie as cookiePlugin } from '@elysiajs/cookie';
import { eq, asc } from 'drizzle-orm';
import { users, apiTokens } from '../../../drizzle/schema';
import { db as database } from '../db';
import { logger } from '../logger';
import { resolveHamAuthUser } from './accounts';
import { validateHamAuthTokenCached } from './hamauth-utils';
import { readSessionUser, sessionCookie, sessionJwt, type AuthUser } from './session';

export type Credential = 'api-token' | 'hamauth' | 'session';

const authenticated = (user: AuthUser, credential: Credential) => ({
  user: { id: user.id, email: user.email, name: user.name } as AuthUser,
  credential
});

// Hash function for API token verification
async function hashToken(token: string): Promise<string> {
  const hasher = new Bun.CryptoHasher('sha256');
  hasher.update(token);
  return hasher.digest('hex');
}

// Create a function that returns an Elysia instance with auth context
export const withAuth = () =>
  new Elysia({ name: 'with-auth' })
    .decorate('db', database)
    .decorate('logger', logger)
    .use(cookiePlugin())
    .use(sessionJwt())
    .derive({ as: 'global' }, async ({ cookie, jwt, db, set, request }) => {
      // Check for Bearer token in Authorization header first
      const authHeader = request.headers.get('authorization');
      if (authHeader?.startsWith('Bearer ')) {
        const rawToken = authHeader.substring(7);

        // First, check if it's an API token from our database
        const hashedToken = await hashToken(rawToken);
        const [tokenRecord] = await db
          .select()
          .from(apiTokens)
          .where(eq(apiTokens.token, hashedToken));

        if (tokenRecord) {
          // Check if token is expired
          if (tokenRecord.expiresAt && new Date(tokenRecord.expiresAt) < new Date()) {
            set.status = 401;
            throw new Error('API token expired');
          }

          // Get user
          const [user] = await db.select().from(users).where(eq(users.id, tokenRecord.userId));

          if (user) {
            // Update last used timestamp (fire and forget)
            db.update(apiTokens)
              .set({ lastUsedAt: new Date() })
              .where(eq(apiTokens.id, tokenRecord.id))
              .execute()
              .catch(() => {
                // Ignore update failures
              });

            return authenticated(user, 'api-token');
          }
        }

        // Not an API token - try validating as HamAuth access token
        logger.info('Bearer token not found in API tokens - validating with HamAuth');
        const hamAuthUserInfo = await validateHamAuthTokenCached(rawToken);

        if (hamAuthUserInfo) {
          logger.info(`Valid HamAuth token for user: ${hamAuthUserInfo.email}`);

          const user = await resolveHamAuthUser(db, hamAuthUserInfo);
          return authenticated(user, 'hamauth');
        }

        // Neither API token nor valid HamAuth token
        logger.warn('Invalid Bearer token - not an API token or HamAuth token');
        set.status = 401;
        throw new Error('Invalid Bearer token');
      }

      if (cookie.ws_token?.value) cookie.ws_token.remove();

      const sessionUser = await readSessionUser(cookie.auth?.value, jwt, db);
      if (sessionUser) return authenticated(sessionUser, 'session');

      // Auto-login in development if no session
      if (process.env.NODE_ENV !== 'production') {
        // Get the first user from database (ordered by creation date)
        const [firstUser] = await db.select().from(users).orderBy(asc(users.createdAt)).limit(1);

        if (firstUser) {
          cookie.auth.set(
            sessionCookie(
              await jwt.sign({
                userId: firstUser.id,
                email: firstUser.email,
                name: firstUser.name
              })
            )
          );
          logger.info(`Auto-logged in as: ${firstUser.email}`);

          return authenticated(firstUser, 'session');
        }
      }

      set.status = 401;
      throw new Error('Authentication required');
    });
