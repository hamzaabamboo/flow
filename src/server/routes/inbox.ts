import { Elysia, t } from 'elysia';
import { eq, and, inArray } from 'drizzle-orm';
import { withAuth } from '../auth/withAuth';
import { inboxItems, tasks } from '../../../drizzle/schema';
import { wsManager } from '../websocket';
import {
  announceCapturedTask,
  captureTaskValues,
  decodeCaptureDetails,
  encodeCaptureDetails,
  splitCaptureText
} from '../utils/capture';
import { conflict, errorResponse, successResponse } from '../utils/errors';
import { verifyColumnOwnership } from '../utils/ownership';

const spaceSchema = t.Union([t.Literal('work'), t.Literal('personal')]);

export const inboxRoutes = new Elysia({ prefix: '/inbox' })
  .use(withAuth())
  .get(
    '/',
    async ({ query, db, user }) => {
      const items = await db
        .select()
        .from(inboxItems)
        .where(
          and(
            eq(inboxItems.userId, user.id),
            eq(inboxItems.space, query.space),
            eq(inboxItems.processed, false)
          )
        )
        .orderBy(inboxItems.createdAt);

      return items.map((item) => {
        const details = decodeCaptureDetails(item);
        return {
          ...item,
          description: details.description ?? null,
          priority: details.priority ?? null,
          deadline: details.deadline ?? null,
          labels: details.labels ?? [],
          link: details.link ?? null
        };
      });
    },
    {
      query: t.Object({ space: spaceSchema })
    }
  )
  .post(
    '/',
    async ({ body, db, user }) => {
      const { title, ...details } = splitCaptureText(body.content);
      const [newItem] = await db
        .insert(inboxItems)
        .values({
          id: body.id,
          userId: user.id,
          space: body.space,
          title,
          description: encodeCaptureDetails(details)
        })
        .onConflictDoNothing()
        .returning();

      if (!newItem) {
        const [saved] = await db
          .select()
          .from(inboxItems)
          .where(and(eq(inboxItems.id, body.id!), eq(inboxItems.userId, user.id)));
        if (!saved) throw conflict('This ID is already in use');
        return successResponse(saved, 'Item was already added');
      }

      // Broadcast inbox update
      wsManager.broadcastToUser(user.id, {
        type: 'inbox-update',
        data: { userId: user.id, space: body.space }
      });

      return successResponse(newItem, 'Item added to inbox');
    },
    {
      body: t.Object({
        id: t.Optional(t.String({ format: 'uuid' })),
        content: t.String({ minLength: 1 }),
        space: spaceSchema
      })
    }
  )
  // Convert inbox item to task
  .post(
    '/convert',
    async ({ body, db, user, set }) => {
      const { itemId, columnId } = body;

      if (!(await verifyColumnOwnership(db, columnId, user.id))) {
        set.status = 404;
        return errorResponse('Column not found');
      }

      const result = await db.transaction(async (tx) => {
        const [item] = await tx
          .update(inboxItems)
          .set({ processed: true, updatedAt: new Date() })
          .where(
            and(
              eq(inboxItems.id, itemId),
              eq(inboxItems.userId, user.id),
              eq(inboxItems.processed, false)
            )
          )
          .returning();

        if (!item) return null;

        const [task] = await tx
          .insert(tasks)
          .values({
            ...captureTaskValues(decodeCaptureDetails(item)),
            columnId,
            title: item.title,
            userId: user.id
          })
          .returning();

        return { task, space: item.space };
      });

      if (!result) {
        set.status = 404;
        return errorResponse('Inbox item not found');
      }

      await announceCapturedTask(db, result.task);

      // Broadcast inbox update
      wsManager.broadcastToUser(user.id, {
        type: 'inbox-update',
        data: { userId: user.id, space: result.space }
      });

      return successResponse(result.task, 'Converted to task');
    },
    {
      body: t.Object({
        itemId: t.String(),
        columnId: t.String()
      })
    }
  )
  // Delete inbox items
  .post(
    '/delete',
    async ({ body, db, user }) => {
      const { itemIds } = body;

      // Get items before deletion to know which space to broadcast
      const itemsToDelete = await db
        .select()
        .from(inboxItems)
        .where(and(inArray(inboxItems.id, itemIds), eq(inboxItems.userId, user.id)));

      await db
        .delete(inboxItems)
        .where(and(inArray(inboxItems.id, itemIds), eq(inboxItems.userId, user.id)));

      // Broadcast inbox updates for each affected space
      const affectedSpaces = new Set(itemsToDelete.map((item) => item.space));
      for (const space of affectedSpaces) {
        wsManager.broadcastToUser(user.id, {
          type: 'inbox-update',
          data: { userId: user.id, space }
        });
      }

      return successResponse(null, `Deleted ${itemIds.length} items`);
    },
    {
      body: t.Object({
        itemIds: t.Array(t.String())
      })
    }
  );
