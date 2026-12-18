import { ZodError, type z } from 'zod';
import { AppError, type ErrorCode } from '@/lib/errors';

export interface ToolSuccess<T> {
  ok: true;
  data: T;
}

export interface ToolFailure {
  ok: false;
  error: {
    code: ErrorCode;
    message: string;
    details?: unknown;
  };
}

export type ToolResult<T = unknown> = ToolSuccess<T> | ToolFailure;

/**
 * Builds a standardized successful tool result envelope (`SRS` §4.4).
 */
export function ok<T>(data: T): ToolSuccess<T> {
  return { ok: true, data };
}

/**
 * Builds a standardized failed tool result envelope (`SRS` §4.4).
 */
export function fail(code: ErrorCode, message: string, details?: unknown): ToolFailure {
  return {
    ok: false,
    error: details !== undefined ? { code, message, details } : { code, message },
  };
}

/**
 * Converts service/validation errors into a sanitized tool failure envelope without leaking stack traces or internals.
 */
export function mapToolError(err: unknown): ToolFailure {
  if (err instanceof ZodError) {
    const firstIssue = err.issues[0]?.message ?? 'Invalid tool arguments';
    return fail('VALIDATION_ERROR', firstIssue, err.flatten().fieldErrors);
  }

  if (err instanceof AppError) {
    if (err.code === 'INTERNAL' || err.code === 'MODEL_UNAVAILABLE') {
      return fail(err.code, 'Unable to complete this task operation right now.');
    }
    return fail(err.code, err.message, err.details);
  }

  return fail('INTERNAL', 'An unexpected error occurred while running the tool.');
}

/**
 * Validates raw tool arguments with Zod, blocks model-supplied userId, and runs the service call safely.
 */
export async function executeToolWithSchema<TSchema extends z.ZodTypeAny, TResult>(
  schema: TSchema,
  rawInput: unknown,
  handler: (parsed: z.infer<TSchema>) => Promise<TResult>,
): Promise<ToolResult<TResult>> {
  if (typeof rawInput === 'object' && rawInput !== null && 'userId' in rawInput) {
    return fail('VALIDATION_ERROR', 'userId is server-injected and must not be supplied.');
  }

  const parsed = schema.safeParse(rawInput);
  if (!parsed.success) {
    return mapToolError(parsed.error);
  }

  try {
    const data = await handler(parsed.data);
    return ok(data);
  } catch (err) {
    return mapToolError(err);
  }
}
