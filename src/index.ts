import { Server } from 'node:http';
import { app } from './app.js';
import { config } from './config/env.js';
import { pool } from './db/pool.js';

function registerProcessErrorHandlers(): void {
  process.on('uncaughtException', (error) => {
    console.error('Uncaught exception, shutting down:', error);
    process.exit(1);
  });

  process.on('unhandledRejection', (reason) => {
    console.error('Unhandled promise rejection, shutting down:', reason);
    process.exit(1);
  });
}

function registerShutdownHandlers(server: Server): void {
  const shutdown = (signal: NodeJS.Signals) => {
    console.log(`${signal} received, closing server...`);
    server.close(async () => {
      await pool.end();
      console.log('Server and database pool closed cleanly');
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

async function startServer(): Promise<void> {
  registerProcessErrorHandlers();

  await pool.query('SELECT 1');
  console.log('Database connected');

  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(`Server running on port ${config.port}`);
  });

  server.on('error', (error) => {
    console.error('Server failed to start:', error);
    process.exit(1);
  });

  registerShutdownHandlers(server);
}

startServer().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
