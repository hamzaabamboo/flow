import { and, eq, isNull } from 'drizzle-orm';
import { users } from '../../../drizzle/schema';
import type { Database } from '../db';
import { forbidden } from '../utils/errors';
import type { HamAuthUserInfo } from './hamauth-utils';

export async function resolveHamAuthUser(
  db: Database,
  { sub, email, name }: HamAuthUserInfo
): Promise<typeof users.$inferSelect> {
  const [linked] = await db.select().from(users).where(eq(users.oidcSubject, sub));
  if (linked) return linked;

  const [created] = await db
    .insert(users)
    .values({ email, name: name || email, oidcSubject: sub })
    .onConflictDoNothing()
    .returning();
  if (created) return created;

  await db
    .update(users)
    .set({ oidcSubject: sub })
    .where(and(eq(users.email, email), isNull(users.oidcSubject)));

  const [claimed] = await db.select().from(users).where(eq(users.oidcSubject, sub));
  if (!claimed) throw forbidden('This email is linked to a different HamAuth account');

  return claimed;
}
