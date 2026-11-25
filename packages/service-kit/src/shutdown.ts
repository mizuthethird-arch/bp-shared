import type { Logger } from 'pino';

export interface ShutdownOptions {
  server: { close: (done: (error?: Error) => void) => unknown };
  /** Message consumers (for example RabbitMQ). Stopped after the HTTP server and before the pool. */
  consumers?: { stop: () => Promise<void> }[] | undefined;
  pool: { end: () => Promise<void> };
  logger: Logger;
  exit?: (code: number) => void;
}

function closeServer(server: ShutdownOptions['server']): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

/**
 * Returns the shutdown function: stops the HTTP server, then each consumer, then the pool, and exits
 * 0 (or 1 if a step failed). A second signal while shutting down is ignored.
 */
export function createShutdown(options: ShutdownOptions): (signal: string) => Promise<void> {
  const exit = options.exit ?? ((code: number) => process.exit(code));
  let running = false;

  return async (signal) => {
    if (running) return;
    running = true;
    options.logger.info({ signal }, 'shutting down');
    try {
      await closeServer(options.server);
      for (const consumer of options.consumers ?? []) {
        await consumer.stop();
      }
      await options.pool.end();
      exit(0);
    } catch (error) {
      options.logger.error({ err: error }, 'shutdown failed');
      exit(1);
    }
  };
}

/** Runs the shutdown on SIGTERM and SIGINT. */
export function listenForShutdown(options: ShutdownOptions): void {
  const shutdown = createShutdown(options);
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}
