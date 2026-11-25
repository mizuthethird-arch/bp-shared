import type {} from 'pino-http';
import type { NextFunction, Request, Response } from 'express';

/** Every error code a service sends: lowercase snake_case, one list. Add new codes here first. */
export const ERROR_CODES = [
  'bad_request',
  'csrf',
  'device_not_remembered',
  'device_revoked',
  'forbidden',
  'idempotency_key_reused',
  'internal',
  'invalid_code',
  'invalid_credentials',
  'invalid_link',
  'link_expired',
  'locked',
  'no_panel_access',
  'not_found',
  'payload_too_large',
  'pin_not_set',
  'pin_session_not_allowed',
  'rate_limited',
  'refresh_reuse',
  'session_expired',
  'validation_error',
  'weak_password',
  'weak_pin',
  'wrong_pin',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ErrorBody {
  error: { code: ErrorCode; message: string };
}

const STATUS_BY_CODE: Record<ErrorCode, number> = {
  bad_request: 400,
  csrf: 403,
  device_not_remembered: 403,
  device_revoked: 403,
  forbidden: 403,
  idempotency_key_reused: 422,
  internal: 500,
  invalid_code: 400,
  invalid_credentials: 401,
  invalid_link: 400,
  link_expired: 410,
  locked: 423,
  no_panel_access: 403,
  not_found: 404,
  payload_too_large: 413,
  pin_not_set: 404,
  pin_session_not_allowed: 403,
  rate_limited: 429,
  refresh_reuse: 401,
  session_expired: 401,
  validation_error: 400,
  weak_password: 422,
  weak_pin: 422,
  wrong_pin: 401,
};

/** An error a route throws on purpose. Its code picks the HTTP status and its message reaches the client. */
export class AppError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'AppError';
    this.code = code;
  }
}

function statusOf(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('status' in error)) return undefined;
  return typeof error.status === 'number' ? error.status : undefined;
}

function bodyOf(code: ErrorCode, message: string): { status: number; body: ErrorBody } {
  return { status: STATUS_BY_CODE[code], body: { error: { code, message } } };
}

/** Turns any throwable into a client-safe status and body. Messages, stacks and SQL of unexpected errors are dropped. */
export function toErrorResponse(error: unknown): { status: number; body: ErrorBody } {
  if (error instanceof AppError) return bodyOf(error.code, error.message);
  const status = statusOf(error);
  if (status === 413) return bodyOf('payload_too_large', 'Request body too large');
  if (status === 400) return bodyOf('bad_request', 'Malformed request');
  return bodyOf('internal', 'Internal server error');
}

/** Terminal Express error middleware. Logs only server errors, through the request logger. */
export function errorHandler(error: unknown, req: Request, res: Response, _next: NextFunction): void {
  const { status, body } = toErrorResponse(error);
  if (status >= 500) req.log.error({ err: error }, 'unhandled request error');
  res.status(status).json(body);
}

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({ error: { code: 'not_found', message: 'Route not found' } });
}
