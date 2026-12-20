import { z } from 'zod';

export const MAX_UPLOAD_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const PRESIGNED_UPLOAD_EXPIRY_SECONDS = 60;

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const IMAGE_EXTENSIONS_BY_MIME_TYPE: Record<
  (typeof ALLOWED_IMAGE_MIME_TYPES)[number],
  string
> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export const presignUploadSchema = z.object({
  contentType: z.enum(ALLOWED_IMAGE_MIME_TYPES),
  fileSize: z.number().int().min(1).max(MAX_UPLOAD_SIZE_BYTES),
});

export type PresignUploadInput = z.infer<typeof presignUploadSchema>;
