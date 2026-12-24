import { once } from 'node:events';
import { connect, createServer, type AddressInfo, type Socket } from 'node:net';
import type { ConfirmChannel } from 'amqplib';
import type { RowDataPacket } from 'mysql2';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPool, type DbPool } from '../../src/db.js';
import type { Broker } from '../../src/messaging/broker.js';
import { createRelay } from '../../src/messaging/relay.js';
import { startStack, waitFor, type TestStack } from './helpers/stack.js';

interface Proxy {
  port: number;
  up(): Promise<void>;
  down(): Promise<void>;
}

let stack: TestStack;
let proxy: Proxy;
let pool: DbPool;

/** Forwards a fixed local port to MySQL, so an outage can be simulated without changing the address. */
async function startProxy(host: string, targetPort: number): Promise<Proxy> {
  const sockets = new Set<Socket>();
  const track = (socket: Socket, other: Socket) => {
    sockets.add(socket);
    socket.on('error', () => undefined);
    socket.on('close', () => {
      sockets.delete(socket);
      other.destroy();
    });
  };
  const server = createServer((client) => {
    const upstream = connect(targetPort, host);
    track(client, upstream);
    track(upstream, client);
    client.pipe(upstream);
    upstream.pipe(client);
  });
  const listenOn = async (port: number) => {
    server.listen(port, '127.0.0.1');
    await once(server, 'listening');
  };
  await listenOn(0);
  const { port } = server.address() as AddressInfo;
  return {
    port,
    async up() {
      if (!server.listening) await listenOn(port);
    },
    async down() {
      if (!server.listening) return;
      const closed = once(server, 'close');
      server.close();
      for (const socket of sockets) socket.destroy();
      await closed;
    },
  };
}

beforeAll(async () => {
  stack = await startStack();
  proxy = await startProxy(stack.mysql.getHost(), stack.mysql.getPort());
  pool = createPool({
    DB_HOST: '127.0.0.1',
    DB_PORT: proxy.port,
    DB_USER: stack.mysql.getUsername(),
    DB_PASSWORD: stack.mysql.getUserPassword(),
    DB_NAME: stack.mysql.getDatabase(),
    DB_CONNECTION_LIMIT: 4,
  });
}, 240_000);

beforeEach(async () => {
  await proxy.up();
  await stack.pool.query('DELETE FROM outbox');
});

afterAll(async () => {
  try {
    await pool.end();
    await proxy.down();
  } finally {
    await stack.stop();
  }
});

async function insertRow(id: string): Promise<void> {
  await stack.pool.query(
    "INSERT INTO outbox (id, type, payload, occurred_at) VALUES (?, 'venue.status', '{}', NOW(3))",
    [id],
  );
}

async function publishedIds(): Promise<string[]> {
  const [rows] = await stack.pool.query<RowDataPacket[]>(
    'SELECT id FROM outbox WHERE published_at IS NOT NULL ORDER BY id',
  );
  return rows.map((row) => String(row['id']));
}

function stubBroker(sent: string[], waitForConfirms: () => Promise<void> = async () => undefined): Broker {
  const channel = {
    publish: (_exchange: string, _key: string, _content: Buffer, options: { messageId: string }) => {
      sent.push(options.messageId);
      return true;
    },
    waitForConfirms,
    close: async () => undefined,
  } as unknown as ConfirmChannel;
  return {
    channel: async () => channel,
    confirmChannel: async () => channel,
    close: async () => undefined,
  };
}

describe('relay when MySQL drops', () => {
  it('publishes new rows after MySQL comes back, without a restart', async () => {
    const sent: string[] = [];
    const errors: unknown[] = [];
    const relay = createRelay({
      pool,
      broker: stubBroker(sent),
      intervalMs: 50,
      onError: (error) => errors.push(error),
    });
    await insertRow('before');
    relay.start();
    try {
      await waitFor(async () => (await publishedIds()).includes('before'));
      await proxy.down();
      const errorsBefore = errors.length;
      await waitFor(() => errors.length >= errorsBefore + 2);

      await proxy.up();
      await insertRow('after');
      await waitFor(async () => (await publishedIds()).includes('after'));
    } finally {
      await relay.stop();
    }

    expect(sent).toContain('after');
    expect(await publishedIds()).toEqual(['after', 'before']);
  });

  it('publishes the row again when MySQL drops in the middle of its batch', async () => {
    const sent: string[] = [];
    const errors: unknown[] = [];
    let dropped = false;
    const broker = stubBroker(sent, async () => {
      if (dropped) return;
      dropped = true;
      await proxy.down();
    });
    const relay = createRelay({ pool, broker, intervalMs: 50, onError: (error) => errors.push(error) });
    await insertRow('halfway');
    relay.start();
    try {
      await waitFor(() => errors.length >= 2);
      expect(sent).toEqual(['halfway']);
      expect(await publishedIds()).toEqual([]);

      await proxy.up();
      await waitFor(async () => (await publishedIds()).length === 1);
    } finally {
      await relay.stop();
    }

    expect(sent).toEqual(['halfway', 'halfway']);
    expect(await publishedIds()).toEqual(['halfway']);
  });

  it('stops while MySQL is down', async () => {
    const errors: unknown[] = [];
    const relay = createRelay({
      pool,
      broker: stubBroker([]),
      intervalMs: 50,
      onError: (error) => errors.push(error),
    });
    await proxy.down();
    relay.start();
    try {
      await waitFor(() => errors.length >= 1);
    } finally {
      await relay.stop();
    }

    const errorsAtStop = errors.length;
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(errors).toHaveLength(errorsAtStop);
  });
});
