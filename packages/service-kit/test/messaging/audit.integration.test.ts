import type { RowDataPacket } from 'mysql2';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createAudit } from '../../src/audit.js';
import { withTransaction } from '../../src/db.js';
import { createOutbox } from '../../src/messaging/outbox.js';
import { startStack, type TestStack } from './helpers/stack.js';

let stack: TestStack;

beforeAll(async () => {
  stack = await startStack();
  await stack.pool.query('CREATE TABLE business_change (id INT PRIMARY KEY)');
}, 240_000);

afterAll(async () => {
  await stack.stop();
});

beforeEach(async () => {
  await stack.pool.query('DELETE FROM outbox');
  await stack.pool.query('DELETE FROM business_change');
});

const audit = createAudit(createOutbox({ producer: 'venue', venueId: 'bar-praza' }));

async function count(table: string): Promise<number> {
  const [rows] = await stack.pool.query<RowDataPacket[]>(`SELECT COUNT(*) AS n FROM ${table}`);
  return Number(rows[0]?.['n']);
}

describe('audit() with a real database', () => {
  it('saves the audit.entry with the business change in one transaction', async () => {
    await withTransaction(stack.pool, async (tx) => {
      await tx.query('INSERT INTO business_change (id) VALUES (1)');
      await audit(tx, { action: 'venue.resume', actor_kind: 'staff', actor_id: 's1', entity: 'venue', entity_id: 'bar-praza' });
    });
    expect(await count('business_change')).toBe(1);
    const [rows] = await stack.pool.query<RowDataPacket[]>('SELECT type, published_at FROM outbox');
    expect(rows).toEqual([expect.objectContaining({ type: 'audit.entry', published_at: null })]);
  });

  it('rolls back the business change when the audit entry cannot be written', async () => {
    await expect(
      withTransaction(stack.pool, async (tx) => {
        await tx.query('INSERT INTO business_change (id) VALUES (1)');
        await audit(tx, { action: '' });
      }),
    ).rejects.toThrow();
    expect(await count('business_change')).toBe(0);
    expect(await count('outbox')).toBe(0);
  });

  it('rolls back the business change when the outbox insert itself fails', async () => {
    await expect(
      withTransaction(stack.pool, async (tx) => {
        await tx.query('INSERT INTO business_change (id) VALUES (1)');
        const failing = new Proxy(tx, {
          get: (target, key) =>
            key === 'query'
              ? (sql: string, params?: unknown[]) =>
                  sql.includes('INSERT INTO outbox') ? Promise.reject(new Error('outbox down')) : target.query(sql, params)
              : Reflect.get(target, key),
        });
        await audit(failing, { action: 'venue.pause' });
      }),
    ).rejects.toThrow('outbox down');
    expect(await count('business_change')).toBe(0);
  });
});
