import { z } from 'zod';

function isValidTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function isPostgresUrl(value: string): boolean {
  return value.startsWith('postgres://') || value.startsWith('postgresql://');
}

export const envSchema = z.object({
  DATABASE_URL: z
    .string()
    .min(1, 'DATABASE_URL is required')
    .refine(isPostgresUrl, 'DATABASE_URL must be a PostgreSQL connection URL'),
  DATABASE_URL_TEST: z
    .string()
    .min(1)
    .refine(isPostgresUrl, 'DATABASE_URL_TEST must be a PostgreSQL connection URL')
    .optional(),
  DIRECT_DATABASE_URL: z
    .string()
    .min(1)
    .refine(isPostgresUrl, 'DIRECT_DATABASE_URL must be a PostgreSQL connection URL')
    .optional(),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(20).default(5),
  DB_POOL_IDLE_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60_000).default(10_000),
  DB_POOL_CONNECTION_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30_000).default(5_000),
  DB_SSL_MODE: z.enum(['disable', 'require', 'verify-full']).optional(),
  AI_PROVIDER: z.enum(['google']).default('google'),
  AI_MODEL: z.string().trim().default(''),
  AI_MODEL_FAST: z.string().trim().default(''),
  AI_MODEL_ADVANCED: z.string().trim().default(''),
  AI_MODEL_FALLBACK: z.string().trim().default(''),
  GEMINI_API_KEY: z.string().trim().default(''),
  AI_MONTHLY_BUDGET_INR: z.coerce.number().positive().default(25),
  AI_BUDGET_WARN_PCT: z.coerce.number().min(1).max(99).default(80),
  AI_USD_TO_INR_RATE: z.coerce.number().positive().default(85),
  APP_TIMEZONE: z
    .string()
    .min(1)
    .default('Asia/Kolkata')
    .refine(isValidTimeZone, 'APP_TIMEZONE must be a valid IANA timezone'),
  MAX_AGENT_STEPS: z.coerce.number().int().positive().default(8),
  MAX_HISTORY_MESSAGES: z.coerce.number().int().positive().default(30),
  MAX_OUTPUT_TOKENS: z.coerce.number().int().positive().default(1024),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
});

export type AppEnv = z.infer<typeof envSchema>;

export function parseEnv(raw: Record<string, string | undefined>): AppEnv {
  const normalized: Record<string, string | undefined> = { ...raw };
  if (normalized.DATABASE_URL_TEST === '') {
    normalized.DATABASE_URL_TEST = undefined;
  }
  if (normalized.DIRECT_DATABASE_URL === '') {
    normalized.DIRECT_DATABASE_URL = undefined;
  }
  if (normalized.DB_SSL_MODE === '') {
    normalized.DB_SSL_MODE = undefined;
  }
  const result = envSchema.safeParse(normalized);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return result.data;
}

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}
