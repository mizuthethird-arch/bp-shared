import express, { type Express, type Request } from 'express';
import helmet from 'helmet';
import type { LevelWithSilent, Logger } from 'pino';
import { errorHandler, notFoundHandler } from './errors.js';
import { createLogger, httpLogger } from './logging.js';

export interface ServiceOptions {
  serviceName: string;
  /** Answers true when the database can be reached. Used by /readyz. */
  ping: () => Promise<boolean>;
  /** Answers true when RabbitMQ can be reached. Used by /readyz after ping succeeds; leave out for a service without a broker. */
  pingBroker?: () => Promise<boolean>;
  /** Registers the service's own routes. They run before the 404 and error handlers. */
  routes?: (app: Express) => void;
  logger?: Logger;
  logLevel?: LevelWithSilent;
  /** TRUST_PROXY from the config: hops or trusted addresses in front of the service. Defaults to 1. */
  trustProxy?: number | string[];
}

/** The exact JSON bytes of the request as text, so a webhook can check a signature made over them. */
export function rawBodyOf(req: Request): string {
  return (req as Request & { rawBody?: string }).rawBody ?? '';
}

async function isReady(options: ServiceOptions): Promise<boolean> {
  try {
    if (!(await options.ping())) return false;
    return options.pingBroker === undefined || (await options.pingBroker());
  } catch {
    return false;
  }
}

/**
 * Builds the Express 5 app every service starts from: request logging, helmet, JSON body,
 * /healthz (also /api/health-check for the legacy Docker HEALTHCHECK), /readyz, the service routes, then 404 not_found and the error handler.
 */
export function createService(options: ServiceOptions): Express {
  const logger = options.logger ?? createLogger(options.logLevel ?? 'info');
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', options.trustProxy ?? 1);
  app.use(httpLogger(logger));
  app.use(helmet());
  app.use(
    express.json({
      limit: '100kb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    }),
  );

  app.get(['/healthz', '/api/health-check'], (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.get('/readyz', async (_req, res) => {
    const ready = await isReady(options);
    res.status(ready ? 200 : 503).json({ status: ready ? 'ok' : 'unavailable' });
  });

  options.routes?.(app);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
