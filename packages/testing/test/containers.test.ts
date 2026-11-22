import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { RowDataPacket } from 'mysql2';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startMysql, startRabbit, type MysqlHandle, type RabbitHandle } from '../src/index.js';

let dir: string;
let mysql: MysqlHandle;
let rabbit: RabbitHandle;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'testing-migrations-'));
  await mkdir(join(dir, 'down'));
  await writeFile(join(dir, '0001_items.sql'), 'CREATE TABLE items (id INT PRIMARY KEY);\n');
  await writeFile(join(dir, 'down', '0001_items.down.sql'), 'DROP TABLE items;\n');
  mysql = await startMysql();
  rabbit = await startRabbit();
});

afterAll(async () => {
  await mysql.stop();
  await rabbit.stop();
  await rm(dir, { recursive: true, force: true });
});

describe('startMysql', () => {
  it('runs the migrations of a folder in a new database', async () => {
    const db = await mysql.createDatabase({ migrationsDir: dir });
    const [rows] = await db.pool.query<RowDataPacket[]>('SHOW TABLES');
    expect(rows.map((row) => String(Object.values(row)[0]))).toContain('items');
    await db.drop();
  });

  it('gives each call its own database', async () => {
    const first = await mysql.createDatabase({ migrationsDir: dir });
    const second = await mysql.createDatabase();
    expect(first.name).not.toBe(second.name);
    const [tables] = await second.pool.query<RowDataPacket[]>('SHOW TABLES');
    expect(tables).toHaveLength(0);
    await first.drop();
    await second.drop();
  });

  it('removes the database on drop', async () => {
    const db = await mysql.createDatabase();
    await db.drop();
    const other = await mysql.createDatabase();
    const [rows] = await other.pool.query<RowDataPacket[]>('SHOW DATABASES LIKE ?', [db.name]);
    expect(rows).toHaveLength(0);
    await other.drop();
  });
});

describe('startRabbit', () => {
  it('declares bp.events and delivers a published event to a test queue', async () => {
    const queue = await rabbit.createQueue('orders.created');
    await rabbit.publish('orders.created', { hello: 'world' });
    expect(await queue.next()).toEqual({ routingKey: 'orders.created', body: { hello: 'world' } });
  });

  it('does not deliver a routing key the queue is not bound to', async () => {
    const queue = await rabbit.createQueue('venue.status');
    await rabbit.publish('staff.invited', {});
    await expect(queue.next(300)).rejects.toThrow('no message');
  });
});
