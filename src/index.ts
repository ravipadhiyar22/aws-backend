import { app } from './app.js';
import { config } from './config.js';
import { logger } from './logger.js';
import { pool } from './db/pool.js';

pool
  .query('SELECT 1')
  .then(() => {
    logger.info('Database connected');

    const server = app.listen(config.PORT, '0.0.0.0', () => {
      logger.info(`Server running on port ${config.PORT}`);
    });

    server.on('error', (err) => {
      logger.error(err, 'Server failed to start');
      process.exit(1);
    });

    process.on('SIGTERM', () => {
      logger.info('SIGTERM received, closing server...');
      server.close(async () => {
        await pool.end();
        process.exit(0);
      });
    });

    process.on('SIGINT', () => {
      logger.info('SIGINT received, closing server...');
      server.close(async () => {
        await pool.end();
        process.exit(0);
      });
    });
  })
  .catch((err) => {
    logger.error(err, 'Database connection failed');
    process.exit(1);
  });
