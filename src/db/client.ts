import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import { getEnv, type AppEnv } from '@/lib/env';
import { logger } from '@/lib/logger';
import * as schema from './schema';

export type PlanoraDatabase = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as unknown as {
  __planoraPool?: Pool | null;
  __planoraDb?: PlanoraDatabase | null;
};

function isLocalConnection(connectionString: string): boolean {
  try {
    const parsed = new URL(connectionString);
    return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

export function buildPoolConfig(
  env: Pick<
    AppEnv,
    | 'DATABASE_URL'
    | 'DB_POOL_MAX'
    | 'DB_POOL_IDLE_TIMEOUT_MS'
    | 'DB_POOL_CONNECTION_TIMEOUT_MS'
    | 'DB_SSL_MODE'
  >,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): PoolConfig {
  let ssl: PoolConfig['ssl'];
  if (env.DB_SSL_MODE === 'disable') {
    ssl = undefined;
  } else if (env.DB_SSL_MODE === 'require') {
    ssl = { rejectUnauthorized: false };
  } else if (env.DB_SSL_MODE === 'verify-full') {
    ssl = { rejectUnauthorized: true };
  } else if (nodeEnv === 'production' && !isLocalConnection(env.DATABASE_URL)) {
    ssl = { rejectUnauthorized: true };
  }

  return {
    connectionString: env.DATABASE_URL,
    max: env.DB_POOL_MAX,
    idleTimeoutMillis: env.DB_POOL_IDLE_TIMEOUT_MS,
    connectionTimeoutMillis: env.DB_POOL_CONNECTION_TIMEOUT_MS,
    allowExitOnIdle: true,
    ssl,
  };
}

export function getPool(): Pool {
  if (!globalForDb.__planoraPool) {
    const env = getEnv();
    const pool = new Pool(buildPoolConfig(env));
    pool.on('error', (err) => {
      logger.error('db_pool_idle_error', {
        error: err instanceof Error ? err.message : String(err),
      });
    });
    globalForDb.__planoraPool = pool;
  }
  return globalForDb.__planoraPool;
}

export function getDb(): PlanoraDatabase {
  if (!globalForDb.__planoraDb) {
    globalForDb.__planoraDb = drizzle(getPool(), { schema });
  }
  return globalForDb.__planoraDb;
}

export async function closeDb(): Promise<void> {
  if (globalForDb.__planoraPool) {
    await globalForDb.__planoraPool.end();
    globalForDb.__planoraPool = null;
    globalForDb.__planoraDb = null;
  }
}
