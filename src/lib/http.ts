import { NextResponse } from 'next/server';
import { mapErrorToHttp, ValidationError } from './errors';
import { logger } from './logger';
import { validateSameOriginMutation } from './origin-guard';

export async function parseJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new ValidationError('Invalid JSON request body');
  }
}

export interface RouteContext {
  requestId: string;
}

type RouteHandler<TArgs extends unknown[]> = (
  request: Request,
  context: RouteContext,
  ...rest: TArgs
) => Promise<Response> | Response;

export function handleRoute<TArgs extends unknown[]>(handler: RouteHandler<TArgs>) {
  return async (request: Request, ...rest: TArgs): Promise<Response> => {
    const requestId = crypto.randomUUID();
    const start = Date.now();
    const url = new URL(request.url);

    try {
      validateSameOriginMutation(request);
      const response = await handler(request, { requestId }, ...rest);
      const headers = new Headers(response.headers);
      headers.set('x-request-id', requestId);

      logger.info('http_request', {
        requestId,
        method: request.method,
        path: url.pathname,
        status: response.status,
        durationMs: Date.now() - start,
      });

      return new NextResponse(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    } catch (err) {
      const mapped = mapErrorToHttp(err);
      logger.error('http_request_error', {
        requestId,
        method: request.method,
        path: url.pathname,
        status: mapped.status,
        code: mapped.body.error.code,
        durationMs: Date.now() - start,
        error: err instanceof Error ? { name: err.name, message: err.message } : String(err),
      });

      return NextResponse.json(mapped.body, {
        status: mapped.status,
        headers: { 'x-request-id': requestId },
      });
    }
  };
}
