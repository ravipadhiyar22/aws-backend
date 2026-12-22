import bcrypt from 'bcrypt';
import { CookieOptions } from 'express';
import jwt, { SignOptions } from 'jsonwebtoken';
import { config } from '../config/env.js';
import { executeQuery } from '../db/query.js';
import { AuthUser } from '../types/models.js';

const POSTGRES_UNIQUE_VIOLATION_CODE = '23505';

export function buildBaseCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    path: '/',
  };
}

export function buildAuthCookieOptions(): CookieOptions {
  return {
    ...buildBaseCookieOptions(),
    maxAge: config.auth.cookieMaxAgeMs,
  };
}

export function signAuthToken(user: AuthUser): string {
  const signOptions: SignOptions = {
    expiresIn: config.auth.jwtExpiresIn as SignOptions['expiresIn'],
  };

  return jwt.sign(user, config.auth.jwtSecret, signOptions);
}

export function isDuplicateEmailError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === POSTGRES_UNIQUE_VIOLATION_CODE
  );
}

function normalizeEmail(rawEmail: string): string {
  return rawEmail.toLowerCase().trim();
}

export async function registerUser(
  email: string,
  password: string,
): Promise<AuthUser> {
  const normalizedEmail = normalizeEmail(email);
  const passwordHash = await bcrypt.hash(
    password,
    config.auth.bcryptSaltRounds,
  );

  const insertResult = await executeQuery(
    'auth.register_user',
    `INSERT INTO users (email, password_hash, role)
     VALUES ($1, $2, 'user')
     RETURNING id, email, role`,
    [normalizedEmail, passwordHash],
  );

  return insertResult.rows[0] as AuthUser;
}

export async function authenticateUser(
  email: string,
  password: string,
): Promise<AuthUser | null> {
  const normalizedEmail = normalizeEmail(email);

  const queryResult = await executeQuery(
    'auth.find_user_by_email',
    `SELECT id, email, password_hash, role
     FROM users
     WHERE email = $1`,
    [normalizedEmail],
  );

  if (queryResult.rowCount === 0) {
    return null;
  }

  const userRow = queryResult.rows[0];
  const isPasswordValid = await bcrypt.compare(password, userRow.password_hash);
  if (!isPasswordValid) {
    return null;
  }

  return {
    id: userRow.id,
    email: userRow.email,
    role: userRow.role,
  };
}
