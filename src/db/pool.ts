import { Pool } from 'pg';
import { config } from '../config.js';
import { logger } from '../logger.js';

const isRds = config.DATABASE_URL.includes('rds.amazonaws.com');

export const pool = new Pool({
  connectionString: config.DATABASE_URL,
  max: 10,
  ssl: isRds ? { rejectUnauthorized: false } : undefined,
});

pool.on('error', (err) => {
  logger.error(err, 'Unexpected Postgres pool error');
});
