import crypto from 'crypto';
import { Value } from '@sinclair/typebox/value';
import { Elysia, t } from 'elysia';
import { db as database } from '../db';
import { logger } from '../logger';
import { HamBotIntegration } from '../integrations/hambot';
import { badRequest, unauthorized } from '../utils/errors';
import { wsManager } from '../websocket';

const hambotPayload = t.Object({
  message: t.Object({
    id: t.Optional(t.String()),
    text: t.String({ minLength: 1 }),
    from: t.Optional(t.String()),
    timestamp: t.Optional(t.String()),
    metadata: t.Optional(t.Any())
  }),
  userId: t.String({ minLength: 1 })
});

const githubPayload = t.Object({
  action: t.Optional(t.String()),
  issue: t.Optional(
    t.Object({
      title: t.String(),
      body: t.Optional(t.Union([t.String(), t.Null()])),
      number: t.Number()
    })
  ),
  repository: t.Optional(t.Object({ full_name: t.String() }))
});

interface SignedRequest {
  body: string;
  signature: string | undefined;
  secret: string | undefined;
}

function verifySignature({ body, signature, secret }: SignedRequest) {
  const expected = Buffer.from(
    crypto
      .createHmac('sha256', secret ?? '')
      .update(body)
      .digest('hex')
  );
  const received = Buffer.from(signature ?? '');

  if (
    !secret ||
    expected.length !== received.length ||
    !crypto.timingSafeEqual(expected, received)
  ) {
    throw unauthorized('Invalid signature');
  }
}

function parseJson(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    throw badRequest('Malformed request body');
  }
}

export const webhookRoutes = new Elysia({ prefix: '/webhook' })
  .decorate('db', database)
  // HamBot webhook endpoint, signed with the hex HMAC-SHA256 of the raw body
  .post(
    '/hambot',
    async ({ body, headers, db, set }) => {
      verifySignature({
        body,
        signature: headers['x-hambot-signature'],
        secret: process.env.HAMBOT_WEBHOOK_SECRET
      });

      const payload = parseJson(body);
      if (!Value.Check(hambotPayload, payload)) throw badRequest('Missing required fields');
      const { message, userId } = payload;

      try {
        const hambot = new HamBotIntegration(db);

        // Add message to user's inbox
        await hambot.receiveMessage(
          {
            id: message.id || crypto.randomUUID(),
            text: message.text,
            from: message.from || 'Unknown',
            timestamp: message.timestamp || new Date().toISOString(),
            metadata: message.metadata
          },
          userId
        );

        // Broadcast inbox update to connected clients
        wsManager.broadcastInboxUpdate(userId, 'personal');

        logger.info({ userId, messageId: message.id }, 'HamBot message processed');
        return { success: true, message: 'Message processed' };
      } catch (error) {
        logger.error(error, 'HamBot webhook processing error');
        set.status = 500;
        return { error: 'Failed to process message' };
      }
    },
    { parse: 'text', body: t.String() }
  )
  // GitHub webhook for task creation from issues
  .post(
    '/github',
    async ({ body, headers, db, set }) => {
      verifySignature({
        body,
        signature: headers['x-hub-signature-256']?.replace(/^sha256=/, ''),
        secret: process.env.GITHUB_WEBHOOK_SECRET
      });

      const payload = parseJson(body);
      if (!Value.Check(githubPayload, payload)) throw badRequest('Unexpected payload');
      const { action, issue, repository } = payload;

      if (action === 'opened' && issue) {
        // Create inbox item from GitHub issue
        const userId = process.env.DEFAULT_USER_ID || 'system';

        try {
          const [inboxItem] = await db
            .insert((await import('../../../drizzle/schema')).inboxItems)
            .values({
              title: `[GitHub] ${issue.title}`,
              description: `${issue.body ?? ''}\n\nRepository: ${repository?.full_name || 'Unknown'}\nIssue: #${issue.number}`,
              space: 'work',
              source: 'github',
              userId
            })
            .returning();

          // Broadcast update
          wsManager.broadcastInboxUpdate(userId, 'work');

          logger.info(
            { repository: repository?.full_name, issueNumber: issue.number },
            'GitHub issue added to inbox'
          );
          return { success: true, itemId: inboxItem.id };
        } catch (error) {
          logger.error(error, 'GitHub webhook error');
          set.status = 500;
          return { error: 'Failed to create inbox item' };
        }
      }

      return { success: true, message: 'Webhook processed' };
    },
    { parse: 'text', body: t.String() }
  );
