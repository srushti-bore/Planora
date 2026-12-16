import { sql } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { GET as getHealth } from '@/app/api/health/route';
import { closeDb, getDb } from '@/db/client';

describe('GET /api/health (integration)', () => {
  afterAll(async () => {
    await closeDb();
  });

  it('targets planora_test and reports connected database status', async () => {
    const db = getDb();
    const dbNameResult = await db.execute<{ current_database: string }>(
      sql`SELECT current_database()`,
    );
    expect(dbNameResult.rows[0]?.current_database).toBe('planora_test');

    const response = await getHealth(new Request('http://localhost:3000/api/health'));
    expect(response.status).toBe(200);
    expect(response.headers.get('x-request-id')).toBeTruthy();

    const body = (await response.json()) as {
      status: string;
      app: string;
      database: string;
      timestamp: string;
    };
    expect(body.status).toBe('ok');
    expect(body.app).toBe('ok');
    expect(body.database).toBe('connected');
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
  });
});
