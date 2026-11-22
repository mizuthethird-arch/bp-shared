import { MySqlContainer } from '@testcontainers/mysql';
import { RabbitMQContainer } from '@testcontainers/rabbitmq';
import { MYSQL_IMAGE } from './mysql.js';
import { RABBIT_IMAGE } from './rabbit.js';

/**
 * Vitest globalSetup: starts one MySQL and one RabbitMQ for the whole run. startMysql() and
 * startRabbit() find them through BP_TEST_* variables, so every test file reuses the same containers.
 * Use it with `globalSetup: ['@barpraza/testing/global-setup']`.
 */
export default async function setup(): Promise<() => Promise<void>> {
  const mysql = await new MySqlContainer(MYSQL_IMAGE).start();
  const rabbit = await new RabbitMQContainer(RABBIT_IMAGE).start();
  process.env['BP_TEST_MYSQL_HOST'] = mysql.getHost();
  process.env['BP_TEST_MYSQL_PORT'] = String(mysql.getPort());
  process.env['BP_TEST_MYSQL_ROOT_PASSWORD'] = mysql.getRootPassword();
  process.env['BP_TEST_RABBIT_URL'] = rabbit.getAmqpUrl();
  return async () => {
    await mysql.stop();
    await rabbit.stop();
  };
}
