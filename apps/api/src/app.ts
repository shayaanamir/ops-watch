import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, type Request } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { isDbReady } from './config/db';
import { env } from './config/env';
import { logger } from './config/logger';
import { errorHandler } from './errors/errorHandler';
import { notFound } from './errors/notFound';
import { apiLimiter } from './middleware/rateLimiters';
import { requestId } from './middleware/requestId';
import { apiRouter } from './routes';

const QUIET_PATHS = new Set(['/health', '/ready']);

/** Builds the Express app without listening, so tests can drive it with Supertest. */
export function createApp(): Express {
  const app = express();
  app.set('trust proxy', env.TRUST_PROXY);

  app.use(requestId);
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as Request).requestId,
      autoLogging: { ignore: (req) => QUIET_PATHS.has(req.url ?? '') },
      customLogLevel: (_req, res, err) => {
        if (err || res.statusCode >= 500) return 'error';
        if (res.statusCode >= 400) return 'warn';
        return 'info';
      },
    }),
  );
  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGINS, credentials: true }));
  app.use(
    express.json({
      limit: '1mb',
      // Keep the exact bytes so webhook signatures can be checked against them.
      verify: (req, _res, buf) => {
        (req as Request).rawBody = buf;
      },
    }),
  );
  app.use(cookieParser());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.get('/ready', (_req, res) => {
    if (isDbReady()) res.json({ status: 'ready' });
    else res.status(503).json({ status: 'not_ready' });
  });

  app.use('/api/v1', apiLimiter, apiRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
