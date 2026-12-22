import cookieParser from 'cookie-parser';
import cors, { CorsOptions } from 'cors';
import express, { Request, Response } from 'express';
import helmet from 'helmet';
import { config } from './config/env.js';
import { logger } from './config/logger.js';
import { pool } from './db/pool.js';
import {
  globalErrorHandler,
  notFoundHandler,
} from './middleware/errorHandler.js';
import { globalApiRateLimiter } from './middleware/rateLimiter.js';
import { requestLogger } from './middleware/requestLogger.js';
import { authRouter } from './routes/auth.js';
import { productsRouter } from './routes/products.js';
import { uploadsRouter } from './routes/uploads.js';

const corsOptions: CorsOptions = {
  origin: (requestOrigin, callback) => {
    // Allow non-browser requests (curl, health checks, server-to-server) with no Origin header.
    if (!requestOrigin) {
      callback(null, true);
      return;
    }

    if (config.isDevelopment && requestOrigin.startsWith('http://localhost:')) {
      callback(null, true);
      return;
    }

    if (config.allowedCorsOrigins.includes(requestOrigin)) {
      callback(null, true);
      return;
    }

    callback(new Error(`CORS blocked for origin: ${requestOrigin}`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  // Expose RFC rate-limit headers and X-Request-Id so browser clients can report/display them.
  exposedHeaders: [
    'RateLimit',
    'RateLimit-Policy',
    'Retry-After',
    'X-Request-Id',
  ],
};

export const app = express();

// Required behind a reverse proxy (Nginx / ALB) so secure cookies and client IPs work properly.
app.set('trust proxy', 1);

app.use(requestLogger);
app.use(cors(corsOptions));
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(express.json());
app.use(cookieParser());

app.get('/health', async (_request: Request, response: Response) => {
  try {
    await pool.query('SELECT 1');
    response.status(200).json({ status: 'ok', db: 'up' });
  } catch (error) {
    logger.error(error, 'Health check failed');
    response.status(503).json({ status: 'error', db: 'down' });
  }
});

app.use('/api', globalApiRateLimiter);
app.use('/api/auth', authRouter);
app.use('/api/products', productsRouter);
app.use('/api/uploads', uploadsRouter);

app.use(notFoundHandler);
app.use(globalErrorHandler);
