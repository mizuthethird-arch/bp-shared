import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startMysql, startRabbit, type MysqlHandle, type RabbitHandle } from '../src/index.js';

let owner: { mysql: MysqlHandle; rabbit: RabbitHandle };

beforeAll(async () => {
  owner = { mysql: await startMysql(), rabbit: await startRabbit() };
});

afterAll(async () => {
  await owner.mysql.stop();
  await owner.rabbit.stop();
});

describe('reuse across files', () => {
  it('connects to the containers named by BP_TEST_* instead of starting new ones', async () => {
    const db = await owner.mysql.createDatabase();
    process.env['BP_TEST_MYSQL_HOST'] = db.pool.pool.config.connectionConfig.host;
    process.env['BP_TEST_MYSQL_PORT'] = String(db.pool.pool.config.connectionConfig.port);
    process.env['BP_TEST_MYSQL_ROOT_PASSWORD'] = String(db.pool.pool.config.connectionConfig.password);
    process.env['BP_TEST_RABBIT_URL'] = owner.rabbit.url;

    const reusedMysql = await startMysql();
    const reusedRabbit = await startRabbit();
    const other = await reusedMysql.createDatabase();
    await other.pool.query('SELECT 1');
    expect(reusedRabbit.url).toBe(owner.rabbit.url);

    await other.drop();
    await reusedMysql.stop();
    await reusedRabbit.stop();
    await db.drop();
    for (const key of ['BP_TEST_MYSQL_HOST', 'BP_TEST_MYSQL_PORT', 'BP_TEST_MYSQL_ROOT_PASSWORD', 'BP_TEST_RABBIT_URL']) {
      delete process.env[key];
    }
  });
});
