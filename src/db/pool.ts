import { Pool } from 'pg';
import { config } from '../config/env.js';
import { logger } from '../config/logger.js';

export const pool = new Pool({
  connectionString: config.database.url,
  max: config.database.maxConnections,
  // AWS RDS uses a managed certificate chain not bundled by default in minimal containers.
  ssl: config.database.isRds ? { rejectUnauthorized: false } : undefined,
});

pool.on('error', (error) => {
  logger.error(error, 'Unexpected Postgres pool error');
});
