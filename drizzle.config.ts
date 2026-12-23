import { config } from 'dotenv';
import { defineConfig } from 'drizzle-kit';

config({ path: '.env.local' });
config();

const url =
  process.env.DRIZZLE_TARGET === 'test'
    ? (process.env.DATABASE_URL_TEST ?? '')
    : process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL || '';

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url,
  },
});
