import crypto from 'node:crypto';
import { Router, Request, Response, NextFunction } from 'express';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { z } from 'zod';
import { config } from '../config.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';

export const uploadsRouter = Router();

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB

const EXTENSION_MAP: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const presignSchema = z.object({
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  fileSize: z.number().int().min(1).max(MAX_FILE_SIZE),
});

const s3Client = new S3Client({ region: config.AWS_REGION });

uploadsRouter.post('/presign', requireAuth, requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!config.S3_BUCKET) {
      res.status(500).json({ error: 'S3_BUCKET is not configured' });
      return;
    }

    const parsed = presignSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid image type or size (max 5MB, jpeg/png/webp)' });
      return;
    }

    const { contentType, fileSize } = parsed.data;
    const ext = EXTENSION_MAP[contentType];
    const key = `products/${crypto.randomUUID()}.${ext}`;

    const command = new PutObjectCommand({
      Bucket: config.S3_BUCKET,
      Key: key,
      ContentType: contentType,
      ContentLength: fileSize,
    });

    const uploadUrl = await getSignedUrl(s3Client, command, { expiresIn: 60 });

    res.json({ uploadUrl, key });
  } catch (err) {
    next(err);
  }
});
