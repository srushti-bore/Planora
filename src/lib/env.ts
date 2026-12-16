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
  AI_PROVIDER: z.enum(['google']).default('google'),
  AI_MODEL: z.string().default(''),
  GEMINI_API_KEY: z.string().default(''),
  APP_TIMEZONE: z
    .string()
    .min(1)
    .default('Asia/Kolkata')
    .refine(isValidTimeZone, 'APP_TIMEZONE must be a valid IANA timezone'),
  MAX_AGENT_STEPS: z.coerce.number().int().positive().default(8),
  MAX_HISTORY_MESSAGES: z.coerce.number().int().positive().default(30),
  MAX_OUTPUT_TOKENS: z.coerce.number().int().positive().default(1024),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
});

export type AppEnv = z.infer<typeof envSchema>;

export function parseEnv(raw: Record<string, string | undefined>): AppEnv {
  const normalized: Record<string, string | undefined> = { ...raw };
  if (normalized.DATABASE_URL_TEST === '') {
    normalized.DATABASE_URL_TEST = undefined;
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
