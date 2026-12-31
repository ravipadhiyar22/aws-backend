import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { Request, Response } from 'express';
import helmet from 'helmet';
import { corsOptions } from './config/cors.js';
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
    response.status(200).json({ status: 'ok,success', db: 'up' });
  } catch (error) {
    console.error('Health check failed:', error);
    response.status(503).json({ status: 'error', db: 'down' });
  }
});

app.use('/api', globalApiRateLimiter);
app.use('/api/auth', authRouter);
app.use('/api/products', productsRouter);
app.use('/api/uploads', uploadsRouter);

app.use(notFoundHandler);
app.use(globalErrorHandler);
