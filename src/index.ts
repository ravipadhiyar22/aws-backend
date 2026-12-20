import { Server } from 'node:http';
import { app } from './app.js';
import { config } from './config/env.js';
import { logger } from './config/logger.js';
import { pool } from './db/pool.js';

function registerShutdownHandlers(server: Server): void {
  const shutdown = (signal: NodeJS.Signals) => {
    logger.info(`${signal} received, closing server...`);
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

async function startServer(): Promise<void> {
  await pool.query('SELECT 1');
  logger.info('Database connected');

  const server = app.listen(config.port, '0.0.0.0', () => {
    logger.info(`Server running on port ${config.port}`);
  });

  server.on('error', (error) => {
    logger.error(error, 'Server failed to start');
    process.exit(1);
  });

  registerShutdownHandlers(server);
}

startServer().catch((error) => {
  logger.error(error, 'Failed to start server');
  process.exit(1);
});
