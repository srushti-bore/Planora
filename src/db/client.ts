import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { getEnv } from '@/lib/env';
import * as schema from './schema';

export type PlanoraDatabase = NodePgDatabase<typeof schema>;

let pool: Pool | null = null;
let dbInstance: PlanoraDatabase | null = null;

export function getPool(): Pool {
  if (!pool) {
    const { DATABASE_URL } = getEnv();
    pool = new Pool({ connectionString: DATABASE_URL });
  }
  return pool;
}

export function getDb(): PlanoraDatabase {
  if (!dbInstance) {
    dbInstance = drizzle(getPool(), { schema });
  }
  return dbInstance;
}

export async function closeDb(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
    dbInstance = null;
  }
}
