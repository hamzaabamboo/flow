import { createHash, randomBytes } from 'crypto';
import { Elysia, t } from 'elysia';
import { db as database } from '../db';
import { HTTPError } from '../utils/errors';
import { resolveHamAuthUser } from './accounts';
import { HAMAUTH_CONFIG, validateHamAuthToken } from './hamauth-utils';
import { readSessionUser, sessionCookie, sessionJwt } from './session';

// OIDC configuration for web login flow
const OIDC_CONFIG = {
  issuer: HAMAUTH_CONFIG.issuer,
  clientId: HAMAUTH_CONFIG.clientId,
  clientSecret: HAMAUTH_CONFIG.clientSecret,
  redirectUri: process.env.OIDC_REDIRECT_URI || 'http://localhost:3000/api/auth/callback',
  scope: 'openid profile email'
};

// Generate PKCE challenge
function generatePKCE() {
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

const LOGIN_MAX_AGE_SECONDS = 10 * 60;
const LOCAL_ORIGIN = 'http://hamflow.local';

export function toLocalPath(returnUrl: string): string {
  if (!URL.canParse(returnUrl, LOCAL_ORIGIN)) return '/';

  const { origin, pathname, search, hash } = new URL(returnUrl, LOCAL_ORIGIN);
  return origin === LOCAL_ORIGIN ? `${pathname.replace(/^\/+/, '/')}${search}${hash}` : '/';
}

export const oidcAuth = new Elysia()
  .decorate('db', database)
  .use(sessionJwt())
  // Initiate OAuth flow
  .get(
    '/api/auth/login',
    async ({ query, set, cookie, jwt }) => {
      const { space = 'work', returnUrl = '/' } = query;

      // Generate state and PKCE
      const state = randomBytes(16).toString('base64url');
      const { verifier, challenge } = generatePKCE();

      cookie.oidc_login.set({
        ...sessionCookie(
          await jwt.sign({
            state,
            verifier,
            space,
            returnUrl: toLocalPath(returnUrl),
            exp: `${LOGIN_MAX_AGE_SECONDS}s`
          })
        ),
        maxAge: LOGIN_MAX_AGE_SECONDS
      });

      // Build authorization URL
      const params = new URLSearchParams({
        response_type: 'code',
        client_id: OIDC_CONFIG.clientId,
        redirect_uri: OIDC_CONFIG.redirectUri,
        scope: OIDC_CONFIG.scope,
        state,
        code_challenge: challenge,
        code_challenge_method: 'S256'
      });

      const authUrl = `${OIDC_CONFIG.issuer}/protocol/openid-connect/auth?${params}`;

      set.status = 302;
      set.headers['Location'] = authUrl;
      return;
    },
    {
      query: t.Object({
        space: t.Optional(t.String()),
        returnUrl: t.Optional(t.String())
      })
    }
  )
  // OAuth callback
  .get(
    '/api/auth/callback',
    async ({ query, set, cookie, db, jwt }) => {
      const { code, state } = query;

      if (!code || !state) {
        set.status = 400;
        return { error: 'Missing code or state' };
      }

      const pendingLogin = await jwt.verify(cookie.oidc_login.value as string | undefined);

      // Signing in from a second tab replaces the cookie, so the first tab starts again
      if (!pendingLogin || pendingLogin.state !== state) {
        set.status = 302;
        set.headers['Location'] = '/login';
        return;
      }
      cookie.oidc_login.remove();

      try {
        // Exchange code for tokens
        const tokenResponse = await fetch(`${OIDC_CONFIG.issuer}/protocol/openid-connect/token`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: new URLSearchParams({
            grant_type: 'authorization_code',
            code,
            redirect_uri: OIDC_CONFIG.redirectUri,
            client_id: OIDC_CONFIG.clientId,
            client_secret: OIDC_CONFIG.clientSecret,
            code_verifier: String(pendingLogin.verifier)
          })
        });

        if (!tokenResponse.ok) {
          throw new Error('Token exchange failed');
        }

        const tokens = await tokenResponse.json();

        // Get user info using shared utility
        const userInfo = await validateHamAuthToken(tokens.access_token);

        if (!userInfo) {
          throw new Error('Failed to fetch user info from HamAuth');
        }

        const user = await resolveHamAuthUser(db, userInfo);

        // Create JWT token
        const token = await jwt.sign({
          userId: user.id,
          email: user.email,
          name: user.name
        });

        // Set cookie
        cookie.auth.set(sessionCookie(token));

        // Store user preference
        cookie.space.set({
          value: String(pendingLogin.space),
          maxAge: 30 * 86400,
          path: '/'
        });

        // Redirect to return URL
        set.status = 302;
        set.headers['Location'] = toLocalPath(String(pendingLogin.returnUrl));
        return;
      } catch (error) {
        if (error instanceof HTTPError) throw error;

        console.error('OAuth error:', error);
        set.status = 500;
        return { error: 'Authentication failed' };
      }
    },
    {
      query: t.Object({
        code: t.Optional(t.String()),
        state: t.Optional(t.String()),
        error: t.Optional(t.String())
      })
    }
  )
  // Logout
  .post('/api/auth/logout', ({ cookie, set }) => {
    cookie.auth.remove();
    cookie.ws_token.remove();

    const logoutUrl = `${OIDC_CONFIG.issuer}/protocol/openid-connect/logout?${new URLSearchParams({
      client_id: OIDC_CONFIG.clientId,
      post_logout_redirect_uri: process.env.FRONTEND_URL || 'http://localhost:3000'
    })}`;

    // Redirect to OIDC logout
    set.status = 302;
    set.headers['Location'] = logoutUrl;
    return;
  })
  // Get current user
  .get('/api/auth/me', async ({ cookie, jwt, db, set }) => {
    const user = await readSessionUser(cookie.auth.value, jwt, db);

    if (!user) {
      set.status = 401;
      return { error: 'Not authenticated' };
    }

    return user;
  })
  // Refresh token
  .post('/api/auth/refresh', async ({ cookie, jwt, db, set }) => {
    const user = await readSessionUser(cookie.auth.value, jwt, db);

    if (!user) {
      set.status = 401;
      return { error: 'Not authenticated' };
    }

    cookie.auth.set(
      sessionCookie(await jwt.sign({ userId: user.id, email: user.email, name: user.name }))
    );

    return { success: true };
  });
