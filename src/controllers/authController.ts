import { NextFunction, Request, Response } from 'express';
import { config } from '../config/env.js';
import {
  authenticateUser,
  buildAuthCookieOptions,
  buildBaseCookieOptions,
  isDuplicateEmailError,
  registerUser,
  signAuthToken,
} from '../services/authService.js';
import { credentialsSchema } from '../validators/authValidators.js';

export async function register(
  request: Request,
  response: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const parsedBody = credentialsSchema.safeParse(request.body);
    if (!parsedBody.success) {
      response
        .status(400)
        .json({ error: 'Valid email and password (min 6 chars) required' });
      return;
    }

    const user = await registerUser(
      parsedBody.data.email,
      parsedBody.data.password,
    );
    const token = signAuthToken(user);

    response.cookie(config.auth.cookieName, token, buildAuthCookieOptions());
    response.status(201).json({ user });
  } catch (error) {
    if (isDuplicateEmailError(error)) {
      response.status(409).json({ error: 'Email already registered' });
      return;
    }
    next(error);
  }
}

export async function login(
  request: Request,
  response: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const parsedBody = credentialsSchema.safeParse(request.body);
    if (!parsedBody.success) {
      response.status(400).json({ error: 'Valid email and password required' });
      return;
    }

    const user = await authenticateUser(
      parsedBody.data.email,
      parsedBody.data.password,
    );
    if (!user) {
      response.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const token = signAuthToken(user);

    response.cookie(config.auth.cookieName, token, buildAuthCookieOptions());
    response.json({ user });
  } catch (error) {
    next(error);
  }
}

export function logout(_request: Request, response: Response): void {
  response.clearCookie(config.auth.cookieName, buildBaseCookieOptions());
  response.json({ message: 'Logged out' });
}

export function getMe(request: Request, response: Response): void {
  response.json({ user: request.user });
}
