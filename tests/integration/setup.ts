import { config } from 'dotenv';
import { resetEnvCache } from '@/lib/env';

config({ path: '.env.local' });
config();

const testDbUrl = process.env.DATABASE_URL_TEST;
if (!testDbUrl) {
  throw new Error('DATABASE_URL_TEST must be set to run integration tests against planora_test.');
}

process.env.DATABASE_URL = testDbUrl;
resetEnvCache();
