import { Elysia, t } from 'elysia';
import { and, eq } from 'drizzle-orm';
import { randomBytes } from 'crypto';
import { withAuth, type Credential } from '../auth/withAuth';
import { apiTokens } from '../../../drizzle/schema';
import { errorResponse } from '../utils/errors';

// Function to generate a random API token
function generateApiToken(): string {
  return randomBytes(32).toString('hex');
}

// Simple hash function using crypto (for Bun compatibility)
async function hashToken(token: string): Promise<string> {
  const hasher = new Bun.CryptoHasher('sha256');
  hasher.update(token);
  return hasher.digest('hex');
}

const rejectApiToken = ({
  credential,
  set
}: {
  credential: Credential;
  set: { status?: number | string };
}) => {
  if (credential !== 'api-token') return undefined;

  set.status = 403;
  return errorResponse('API tokens cannot manage API tokens');
};

export const apiTokensRoutes = new Elysia({ prefix: '/api-tokens' })
  .use(withAuth())
  // List user's API tokens
  .get('/', async ({ db, user }) => {
    const tokens = await db
      .select({
        id: apiTokens.id,
        name: apiTokens.name,
        lastUsedAt: apiTokens.lastUsedAt,
        expiresAt: apiTokens.expiresAt,
        createdAt: apiTokens.createdAt
      })
      .from(apiTokens)
      .where(eq(apiTokens.userId, user.id));

    return tokens;
  })
  // Create new API token
  .post(
    '/',
    async ({ body, db, user, set }) => {
      const expiresAt = body.expiresAt ? new Date(body.expiresAt) : null;

      if (expiresAt && !(expiresAt.getTime() > Date.now())) {
        set.status = 400;
        return errorResponse('expiresAt must be a future date');
      }

      const rawToken = generateApiToken();
      const hashedToken = await hashToken(rawToken);

      const [newToken] = await db
        .insert(apiTokens)
        .values({
          userId: user.id,
          name: body.name,
          token: hashedToken,
          expiresAt
        })
        .returning({
          id: apiTokens.id,
          name: apiTokens.name,
          createdAt: apiTokens.createdAt
        });

      // Return the unhashed token only once
      return {
        ...newToken,
        token: rawToken
      };
    },
    {
      beforeHandle: rejectApiToken,
      body: t.Object({
        name: t.String({ minLength: 1, maxLength: 255 }),
        expiresAt: t.Optional(t.String())
      })
    }
  )
  // Delete/revoke API token
  .delete(
    '/:id',
    async ({ params, db, user, set }) => {
      const [deleted] = await db
        .delete(apiTokens)
        .where(and(eq(apiTokens.id, params.id), eq(apiTokens.userId, user.id)))
        .returning({ id: apiTokens.id });

      if (!deleted) {
        set.status = 404;
        return errorResponse('API token not found');
      }

      return { success: true, id: deleted.id };
    },
    {
      beforeHandle: rejectApiToken,
      params: t.Object({ id: t.String({ format: 'uuid' }) })
    }
  );
