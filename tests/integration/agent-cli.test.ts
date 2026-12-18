import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getDb } from '@/db/client';
import { tasks } from '@/db/schema';
import { LOCAL_USER_ID } from '@/lib/current-user';

const execFileAsync = promisify(execFile);

describe('Phase 3 Agent CLI End-to-End against planora_test', () => {
  beforeEach(async () => {
    const db = getDb();
    await db.delete(tasks).where(eq(tasks.userId, LOCAL_USER_ID));
  });

  afterAll(async () => {
    const db = getDb();
    await db.delete(tasks).where(eq(tasks.userId, LOCAL_USER_ID));
    await closeDb();
  });

  it('creates and completes "buy milk" via scripts/agent-cli.ts --mock printing every step, and fails closed without --mock', async () => {
    // 1. Add task via CLI --mock
    const createRun = await execFileAsync(
      process.execPath,
      [
        '--import',
        './scripts/tsconfig-loader.mjs',
        'scripts/agent-cli.ts',
        '--mock',
        'add task buy milk tomorrow 5pm',
      ],
      { cwd: process.cwd(), env: process.env, timeout: 30000 },
    );

    expect(createRun.stdout).toContain('Tool call: createTask');
    expect(createRun.stdout).toContain('"ok":true');
    expect(createRun.stdout).toContain('Final Answer');

    // 2. Complete the milk task via sequential getAllTasks -> completeTask
    const completeRun = await execFileAsync(
      process.execPath,
      [
        '--import',
        './scripts/tsconfig-loader.mjs',
        'scripts/agent-cli.ts',
        '--mock',
        'complete the milk task',
      ],
      { cwd: process.cwd(), env: process.env, timeout: 30000 },
    );

    expect(completeRun.stdout).toContain('Tool call: getAllTasks');
    expect(completeRun.stdout).toContain('Tool call: completeTask');
    expect(completeRun.stdout).toContain('"completed":true');

    // Verify PostgreSQL state in planora_test
    const rows = await getDb().select().from(tasks).where(eq(tasks.userId, LOCAL_USER_ID));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.title).toBe('buy milk');
    expect(rows[0]?.completed).toBe(true);
  }, 30000);

  it('fails closed in default live mode without --mock when D-041 VERIFIED_FREE_TIER_MODELS is empty', async () => {
    await expect(
      execFileAsync(
        process.execPath,
        [
          '--import',
          './scripts/tsconfig-loader.mjs',
          'scripts/agent-cli.ts',
          '--no-usage',
          'add task buy milk',
        ],
        { cwd: process.cwd(), env: process.env, timeout: 25000 },
      ),
    ).rejects.toMatchObject({
      stderr: expect.stringContaining('D-041'),
    });
  }, 30000);
});
