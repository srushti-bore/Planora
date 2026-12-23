import { sql } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { closeDb, getDb, getPool } from '@/db/client';

describe('WP-8D Database Pool Concurrency & Lifecycle (planora_test)', () => {
  afterAll(async () => {
    await closeDb();
  });

  it('handles 20 concurrent queries within bounded pool without client leaks or errors', async () => {
    const db = getDb();
    const pool = getPool();

    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) => db.execute(sql`SELECT ${i + 1}::int AS val`)),
    );

    expect(results).toHaveLength(20);
    for (let i = 0; i < 20; i += 1) {
      expect(results[i]?.rows[0]).toEqual({ val: i + 1 });
    }
    expect(pool.waitingCount).toBe(0);

    await closeDb();
    // Re-acquiring pool after closeDb() works cleanly
    const healthPing = await getDb().execute(sql`SELECT 1 AS ok`);
    expect(healthPing.rows[0]).toEqual({ ok: 1 });
  });
});
