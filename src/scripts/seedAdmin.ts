import 'dotenv/config';
import bcrypt from 'bcrypt';
import { pool } from '../db/pool.js';
import { logger } from '../logger.js';

async function seedAdmin() {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;

  if (!email || !password) {
    logger.error('ADMIN_EMAIL and ADMIN_PASSWORD must be set');
    process.exit(1);
  }

  const passwordHash = await bcrypt.hash(password, 10);

  const result = await pool.query(
    `INSERT INTO users (email, password_hash, role)
     VALUES ($1, $2, 'admin')
     ON CONFLICT (email) DO NOTHING
     RETURNING id, email, role`,
    [email.toLowerCase().trim(), passwordHash],
  );

  if (result.rowCount === 0) {
    logger.info('Admin user already exists, skipping');
  } else {
    logger.info({ user: result.rows[0] }, 'Admin user created');
  }

  await pool.end();
}

seedAdmin().catch((err) => {
  logger.error(err, 'Failed to seed admin');
  process.exit(1);
});
