import { Router } from 'express';
import { createPresignedUpload } from '../controllers/uploadController.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { uploadPresignRateLimiter } from '../middleware/rateLimiter.js';

export const uploadsRouter = Router();

uploadsRouter.post(
  '/presign',
  requireAuth,
  requireAdmin,
  uploadPresignRateLimiter,
  createPresignedUpload,
);
