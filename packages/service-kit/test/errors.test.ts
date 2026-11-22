import type { NextFunction, Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import {
  AppError,
  ERROR_CODES,
  errorHandler,
  notFoundHandler,
  toErrorResponse,
} from '../src/errors.js';

function fakeResponse() {
  const res = { status: vi.fn(), json: vi.fn() };
  res.status.mockReturnValue(res);
  return res;
}

describe('ERROR_CODES', () => {
  it('are all lowercase snake_case', () => {
    for (const code of ERROR_CODES) expect(code).toMatch(/^[a-z]+(_[a-z]+)*$/);
  });

  it('include the shared codes', () => {
    expect(ERROR_CODES).toEqual(
      expect.arrayContaining([
        'validation_error',
        'not_found',
        'forbidden',
        'csrf',
        'rate_limited',
        'session_expired',
        'internal',
      ]),
    );
  });
});

describe('toErrorResponse', () => {
  it('maps an AppError to its status and body', () => {
    expect(toErrorResponse(new AppError('not_found', 'No such order'))).toEqual({
      status: 404,
      body: { error: { code: 'not_found', message: 'No such order' } },
    });
  });

  it('gives every code a status between 400 and 599', () => {
    for (const code of ERROR_CODES) {
      const { status } = toErrorResponse(new AppError(code, 'x'));
      expect(status).toBeGreaterThanOrEqual(400);
      expect(status).toBeLessThan(600);
    }
  });

  it('maps a body parser 413 to payload_too_large', () => {
    expect(toErrorResponse({ status: 413 }).body.error.code).toBe('payload_too_large');
  });

  it('maps a body parser 400 to bad_request', () => {
    expect(toErrorResponse({ status: 400 }).body.error.code).toBe('bad_request');
  });

  it.each([new Error('SELECT * FROM users'), 'text', null, { status: 'x' }])(
    'hides the details of %s behind internal',
    (error) => {
      expect(toErrorResponse(error)).toEqual({
        status: 500,
        body: { error: { code: 'internal', message: 'Internal server error' } },
      });
    },
  );
});

describe('errorHandler', () => {
  it('logs unexpected errors and answers 500', () => {
    const res = fakeResponse();
    const log = { error: vi.fn() };
    errorHandler(new Error('boom'), { log } as unknown as Request, res as unknown as Response, vi.fn() as NextFunction);
    expect(log.error).toHaveBeenCalledOnce();
    expect(res.status).toHaveBeenCalledWith(500);
  });

  it('does not log expected errors', () => {
    const res = fakeResponse();
    const log = { error: vi.fn() };
    errorHandler(new AppError('forbidden', 'No'), { log } as unknown as Request, res as unknown as Response, vi.fn() as NextFunction);
    expect(log.error).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({ error: { code: 'forbidden', message: 'No' } });
  });
});

describe('notFoundHandler', () => {
  it('answers 404 not_found', () => {
    const res = fakeResponse();
    notFoundHandler({} as Request, res as unknown as Response);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ error: { code: 'not_found', message: 'Route not found' } });
  });
});
