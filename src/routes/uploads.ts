import crypto from 'node:crypto';
import { NextFunction, Request, Response, Router } from 'express';
import { config } from '../config/env.js';
import { logAuditEvent } from '../config/logger.js';
import { createPresignedUploadUrl } from '../lib/s3.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { uploadPresignRateLimiter } from '../middleware/rateLimiter.js';
import {
  IMAGE_EXTENSIONS_BY_MIME_TYPE,
  PRESIGNED_UPLOAD_EXPIRY_SECONDS,
  presignUploadSchema,
} from '../validators/uploadValidators.js';

export const uploadsRouter = Router();

uploadsRouter.post(
  '/presign',
  requireAuth,
  requireAdmin,
  uploadPresignRateLimiter,
  async (
    request: Request,
    response: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      if (!config.aws.s3Bucket) {
        response.status(500).json({ error: 'S3_BUCKET is not configured' });
        return;
      }

      const parsedBody = presignUploadSchema.safeParse(request.body);
      if (!parsedBody.success) {
        response.status(400).json({
          error: 'Invalid image type or size (max 5MB, jpeg/png/webp)',
        });
        return;
      }

      const { contentType, fileSize } = parsedBody.data;
      const fileExtension = IMAGE_EXTENSIONS_BY_MIME_TYPE[contentType];
      const objectKey = `products/${crypto.randomUUID()}.${fileExtension}`;

      const uploadUrl = await createPresignedUploadUrl({
        key: objectKey,
        contentType,
        fileSizeBytes: fileSize,
        expiresInSeconds: PRESIGNED_UPLOAD_EXPIRY_SECONDS,
      });

      logAuditEvent('info', 'upload.presign.created', {
        reqId: request.id ? String(request.id) : undefined,
        userId: request.user?.id,
        contentType,
        fileSize,
      });

      response.json({ uploadUrl, key: objectKey });
    } catch (error) {
      next(error);
    }
  },
);
