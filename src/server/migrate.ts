import { join } from 'path';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';

import { connectionString } from './db';

export async function runMigrations(
  url = connectionString,
  migrationsFolder = join(process.cwd(), 'drizzle', 'migrations')
) {
  const client = postgres(url, { max: 1, onnotice: () => {} });

  try {
    await migrate(drizzle(client), { migrationsFolder });
  } finally {
    await client.end();
  }
}
