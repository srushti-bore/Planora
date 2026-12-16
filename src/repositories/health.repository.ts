import { sql } from 'drizzle-orm';
import { getDb } from '@/db/client';

export const healthRepository = {
  async ping(): Promise<boolean> {
    try {
      const db = getDb();
      await db.execute(sql`SELECT 1`);
      return true;
    } catch {
      return false;
    }
  },
};
