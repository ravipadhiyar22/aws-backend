import 'dotenv/config';
import bcrypt from 'bcrypt';
import { config } from '../config/env.js';
import { pool } from '../db/pool.js';

async function seedAdminUser(): Promise<void> {
  const adminEmail = process.env.ADMIN_EMAIL;
  const adminPassword = process.env.ADMIN_PASSWORD;

  if (!adminEmail || !adminPassword) {
    console.error('ADMIN_EMAIL and ADMIN_PASSWORD must be set');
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
    console.log('Admin user already exists, skipping');
  } else {
    console.log('Admin user created:', insertResult.rows[0]);
  }

  await pool.end();
}

seedAdminUser().catch((error) => {
  console.error('Failed to seed admin:', error);
  process.exit(1);
});
