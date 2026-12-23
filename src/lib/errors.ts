import { ZodError } from 'zod';

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'BUDGET_EXCEEDED'
  | 'MODEL_UNAVAILABLE'
  | 'INTERNAL';

export interface ApiErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    details?: unknown;
  };
}

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly statusCode: number;
  readonly details?: unknown;

  constructor(code: ErrorCode, statusCode: number, message: string, details?: unknown) {
    super(message);
    this.name = new.target.name;
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Validation failed', details?: unknown) {
    super('VALIDATION_ERROR', 400, message, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required') {
    super('UNAUTHORIZED', 401, message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Cross-origin request rejected') {
    super('FORBIDDEN', 403, message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super('NOT_FOUND', 404, message);
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource state conflict', details?: unknown) {
    super('CONFLICT', 409, message, details);
  }
}

export class RateLimitedError extends AppError {
  constructor(message = 'Rate limit exceeded') {
    super('RATE_LIMITED', 429, message);
  }
}

export class BudgetExceededError extends AppError {
  constructor(
    message = 'Monthly AI usage budget ceiling reached. Classic task management remains available.',
    details?: unknown,
  ) {
    super('BUDGET_EXCEEDED', 429, message, details);
  }
}

export class ModelUnavailableError extends AppError {
  constructor(message = 'The AI model is currently unavailable. Please try again later.') {
    super('MODEL_UNAVAILABLE', 503, message);
  }
}

export class InternalError extends AppError {
  constructor(message = 'An internal error occurred') {
    super('INTERNAL', 500, message);
  }
}

export function mapErrorToHttp(err: unknown): { status: number; body: ApiErrorBody } {
  if (err instanceof ZodError) {
    return {
      status: 400,
      body: {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid request input',
          details: err.flatten().fieldErrors,
        },
      },
    };
  }

  if (err instanceof AppError) {
    const safeMessage =
      err.code === 'INTERNAL'
        ? 'An internal error occurred'
        : err.code === 'MODEL_UNAVAILABLE'
          ? 'The AI model is currently unavailable. Please try again later.'
          : err.message;

    return {
      status: err.statusCode,
      body: {
        error: {
          code: err.code,
          message: safeMessage,
          ...(err.details !== undefined && err.code !== 'INTERNAL' ? { details: err.details } : {}),
        },
      },
    };
  }

  return {
    status: 500,
    body: {
      error: {
        code: 'INTERNAL',
        message: 'An internal error occurred',
      },
    },
  };
}
