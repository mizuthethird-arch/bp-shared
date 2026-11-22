import { describe, expect, it, vi } from 'vitest';
import { createShutdown, listenForShutdown } from '../src/shutdown.js';

function setup(options: { serverFails?: boolean; consumerFails?: boolean; poolFails?: boolean } = {}) {
  const calls: string[] = [];
  const logger = { info: vi.fn(), error: vi.fn() };
  const exit = vi.fn();
  const deps = {
    server: {
      close: (done: (error?: Error) => void) => {
        calls.push('server');
        done(options.serverFails ? new Error('close failed') : undefined);
      },
    },
    consumers: [
      { stop: () => (calls.push('consumer-1'), options.consumerFails ? Promise.reject(new Error('stop failed')) : Promise.resolve()) },
      { stop: () => (calls.push('consumer-2'), Promise.resolve()) },
    ],
    pool: { end: () => (calls.push('pool'), options.poolFails ? Promise.reject(new Error('end failed')) : Promise.resolve()) },
    logger: logger as never,
    exit,
  };
  return { calls, logger, exit, deps };
}

describe('createShutdown', () => {
  it('stops the server, then the consumers, then the pool, and exits 0', async () => {
    const { calls, exit, deps } = setup();
    await createShutdown(deps)('SIGTERM');
    expect(calls).toEqual(['server', 'consumer-1', 'consumer-2', 'pool']);
    expect(exit).toHaveBeenCalledWith(0);
  });

  it('works without consumers', async () => {
    const { calls, exit, deps } = setup();
    await createShutdown({ ...deps, consumers: undefined })('SIGINT');
    expect(calls).toEqual(['server', 'pool']);
    expect(exit).toHaveBeenCalledWith(0);
  });

  it.each([{ serverFails: true }, { consumerFails: true }, { poolFails: true }])('exits 1 and logs when %j', async (failure) => {
    const { logger, exit, deps } = setup(failure);
    await createShutdown(deps)('SIGTERM');
    expect(logger.error).toHaveBeenCalledOnce();
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('ignores a second signal while shutting down', async () => {
    const { calls, deps } = setup();
    const shutdown = createShutdown(deps);
    await Promise.all([shutdown('SIGTERM'), shutdown('SIGINT')]);
    expect(calls.filter((call) => call === 'pool')).toHaveLength(1);
  });
});

describe('listenForShutdown', () => {
  it('shuts down on SIGTERM and on SIGINT', async () => {
    const { exit, deps } = setup();
    listenForShutdown(deps);
    process.emit('SIGTERM');
    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(0));
    process.emit('SIGINT');
    expect(exit).toHaveBeenCalledOnce();
    process.removeAllListeners('SIGTERM');
    process.removeAllListeners('SIGINT');
  });
});

describe('default exit', () => {
  it('calls process.exit when no exit function is given', async () => {
    const { deps } = setup();
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    await createShutdown({ ...deps, exit: undefined })('SIGTERM');
    expect(exit).toHaveBeenCalledWith(0);
    exit.mockRestore();
  });
});
