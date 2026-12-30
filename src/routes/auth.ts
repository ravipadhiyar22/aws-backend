import { Router } from 'express';
import {
  getMe,
  login,
  logout,
  register,
} from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';
import {
  loginRateLimiter,
  registerRateLimiter,
} from '../middleware/rateLimiter.js';

export const authRouter = Router();

authRouter.post('/register', registerRateLimiter, register);
authRouter.post('/login', loginRateLimiter, login);
authRouter.post('/logout', logout);
authRouter.get('/me', requireAuth, getMe);
