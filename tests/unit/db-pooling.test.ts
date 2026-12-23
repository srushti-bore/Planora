import { afterEach, describe, expect, it } from 'vitest';
import { buildPoolConfig, closeDb } from '@/db/client';
import { parseEnv } from '@/lib/env';

describe('WP-8D Production Database Pooling & Env Validation', () => {
  afterEach(async () => {
    await closeDb();
  });

  it('validates pooling env defaults and fails safely when DATABASE_URL is missing', () => {
    expect(() => parseEnv({})).toThrow('Invalid environment configuration');

    const env = parseEnv({
      DATABASE_URL: 'postgresql://user:pass@db.example.com:6543/postgres',
      DIRECT_DATABASE_URL: '',
      DB_SSL_MODE: '',
    });

    expect(env.DB_POOL_MAX).toBe(5);
    expect(env.DB_POOL_IDLE_TIMEOUT_MS).toBe(10_000);
    expect(env.DB_POOL_CONNECTION_TIMEOUT_MS).toBe(5_000);
    expect(env.DIRECT_DATABASE_URL).toBeUndefined();
    expect(env.DB_SSL_MODE).toBeUndefined();
  });

  it('builds serverless-safe PoolConfig with production TLS defaults and explicit SSL modes', () => {
    const prodRemote = parseEnv({
      DATABASE_URL: 'postgresql://user:pass@pooler.supabase.com:6543/postgres',
      DB_POOL_MAX: '4',
      DB_POOL_IDLE_TIMEOUT_MS: '8000',
      DB_POOL_CONNECTION_TIMEOUT_MS: '3000',
    });

    const prodCfg = buildPoolConfig(prodRemote, 'production');
    expect(prodCfg.max).toBe(4);
    expect(prodCfg.idleTimeoutMillis).toBe(8000);
    expect(prodCfg.connectionTimeoutMillis).toBe(3000);
    expect(prodCfg.allowExitOnIdle).toBe(true);
    expect(prodCfg.ssl).toEqual({ rejectUnauthorized: true });

    const devLocalCfg = buildPoolConfig(
      parseEnv({ DATABASE_URL: 'postgresql://user:pass@localhost:5432/planora_dev' }),
      'production',
    );
    expect(devLocalCfg.ssl).toBeUndefined();

    const requireCfg = buildPoolConfig(
      parseEnv({
        DATABASE_URL: 'postgresql://user:pass@pooler.supabase.com:6543/postgres',
        DB_SSL_MODE: 'require',
      }),
      'production',
    );
    expect(requireCfg.ssl).toEqual({ rejectUnauthorized: false });

    const disabledCfg = buildPoolConfig(
      parseEnv({
        DATABASE_URL: 'postgresql://user:pass@pooler.supabase.com:6543/postgres',
        DB_SSL_MODE: 'disable',
      }),
      'production',
    );
    expect(disabledCfg.ssl).toBeUndefined();
  });
});
