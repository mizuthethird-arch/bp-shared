import { createHash } from 'node:crypto';
import type { Request, RequestHandler } from 'express';
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { withTransaction, type DbPool } from '../db.js';
import { AppError } from '../errors.js';

export interface IdempotentResult {
  status: number;
  body: unknown;
}

export type IdempotentHandler = (req: Request, tx: PoolConnection) => Promise<IdempotentResult>;

const KEY_TTL_HOURS = 24;
const MAX_KEY_LENGTH = 100;

function hashOf(body: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify(body ?? null))
    .digest('hex');
}

function keyOf(req: Request): string {
  const key = req.header('Idempotency-Key');
  if (key === undefined || key.length === 0 || key.length > MAX_KEY_LENGTH) {
    throw new AppError('bad_request', 'Idempotency-Key header is required (1 to 100 characters)');
  }
  return key;
}

async function storedResponse(tx: PoolConnection, key: string, scope: string, hash: string): Promise<IdempotentResult> {
  const [rows] = await tx.query<RowDataPacket[]>(
    'SELECT request_hash, response FROM idempotency_keys WHERE `key` = ? AND scope = ?',
    [key, scope],
  );
  const row = rows[0];
  if (row?.['request_hash'] !== hash) {
    throw new AppError('idempotency_key_reused', 'This Idempotency-Key was used with a different request');
  }
  return row['response'] as IdempotentResult;
}

/**
 * Wraps a POST handler so the same Idempotency-Key plus the same body runs it once. The key is saved in the
 * service's idempotency_keys table inside the handler's transaction, so a failed handler leaves no key and a
 * second call with the same key waits for the first one and then gets its stored status and body.
 * A different body with the same key answers 422 idempotency_key_reused. Keys expire after 24 h.
 */
export function idempotent(pool: DbPool, scope: string, handler: IdempotentHandler): RequestHandler {
  return async (req, res, next) => {
    try {
      const key = keyOf(req);
      const hash = hashOf(req.body);
      const result = await withTransaction(pool, async (tx) => {
        await tx.query('DELETE FROM idempotency_keys WHERE `key` = ? AND scope = ? AND expires_at < NOW(3)', [key, scope]);
        const [inserted] = await tx.query<ResultSetHeader>(
          'INSERT IGNORE INTO idempotency_keys (`key`, scope, request_hash, expires_at) VALUES (?, ?, ?, DATE_ADD(NOW(3), INTERVAL ? HOUR))',
          [key, scope, hash, KEY_TTL_HOURS],
        );
        if (inserted.affectedRows === 0) return storedResponse(tx, key, scope, hash);
        const fresh = await handler(req, tx);
        await tx.query('UPDATE idempotency_keys SET response = ? WHERE `key` = ? AND scope = ?', [
          JSON.stringify(fresh),
          key,
          scope,
        ]);
        return fresh;
      });
      res.status(result.status).json(result.body);
    } catch (error) {
      next(error);
    }
  };
}
