import 'dotenv/config';
import bcrypt from 'bcrypt';
import { config } from '../config/env.js';
import { logger } from '../config/logger.js';
import { pool } from '../db/pool.js';

async function seedAdminUser(): Promise<void> {
  const adminEmail = process.env.ADMIN_EMAIL;
  const adminPassword = process.env.ADMIN_PASSWORD;

  if (!adminEmail || !adminPassword) {
    logger.error('ADMIN_EMAIL and ADMIN_PASSWORD must be set');
    process.exit(1);
  }

  const passwordHash = await bcrypt.hash(
    adminPassword,
    config.auth.bcryptSaltRounds,
  );

  const insertResult = await pool.query(
    `INSERT INTO users (email, password_hash, role)
     VALUES ($1, $2, 'admin')
     ON CONFLICT (email) DO NOTHING
     RETURNING id, email, role`,
    [adminEmail.toLowerCase().trim(), passwordHash],
  );

  if (insertResult.rowCount === 0) {
    logger.info('Admin user already exists, skipping');
  } else {
    logger.info({ user: insertResult.rows[0] }, 'Admin user created');
  }

  await pool.end();
}

seedAdminUser().catch((error) => {
  logger.error(error, 'Failed to seed admin');
  process.exit(1);
});
