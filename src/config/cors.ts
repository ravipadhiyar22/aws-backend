import { CorsOptions } from 'cors';
import { config } from './env.js';

export const corsOptions: CorsOptions = {
  origin: config.allowedCorsOrigins,
  credentials: true,
  methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  exposedHeaders: ['RateLimit', 'RateLimit-Policy', 'Retry-After', 'X-Request-Id'],
};
