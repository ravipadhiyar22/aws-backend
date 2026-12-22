import { Server } from 'node:http';
import { app } from './app.js';
import { config } from './config/env.js';
import { logger } from './config/logger.js';
import { pool } from './db/pool.js';

function registerProcessErrorHandlers(): void {
  // Log fatal process errors then exit so PM2 restarts the service from a clean state.
  process.on('uncaughtException', (error) => {
    logger.fatal({ err: error }, 'Uncaught exception, shutting down');
    process.exit(1);
  });

  process.on('unhandledRejection', (reason) => {
    logger.fatal({ err: reason }, 'Unhandled promise rejection, shutting down');
    process.exit(1);
  });
}

function registerShutdownHandlers(server: Server): void {
  const shutdown = (signal: NodeJS.Signals) => {
    logger.info({ signal }, 'Shutdown signal received, closing server');
    server.close(async () => {
      await pool.end();
      logger.info('Server and database pool closed cleanly');
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

async function startServer(): Promise<void> {
  registerProcessErrorHandlers();

  await pool.query('SELECT 1');
  logger.info('Database connected');

  const server = app.listen(config.port, '0.0.0.0', () => {
    logger.info(
      {
        port: config.port,
        nodeEnv: config.nodeEnv,
        logLevel: config.logging.level,
      },
      'Server started',
    );
  });

  server.on('error', (error) => {
    logger.error({ err: error }, 'Server failed to start');
    process.exit(1);
  });

  registerShutdownHandlers(server);
}

startServer().catch((error) => {
  logger.fatal({ err: error }, 'Failed to start server');
  process.exit(1);
});
