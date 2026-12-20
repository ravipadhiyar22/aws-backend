import {
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { config } from '../config/env.js';

const DEFAULT_UPLOAD_EXPIRY_SECONDS = 60;

/**
 * Shared S3 client using the AWS SDK v3 default credential provider chain:
 * - Locally: reads ~/.aws/credentials and ~/.aws/config (honors AWS_PROFILE if set, otherwise [default]).
 * - On EC2: retrieves temporary credentials from the attached IAM instance role via IMDSv2.
 */
export const s3Client = new S3Client({
  region: config.aws.region,
});

export interface PresignedUploadInput {
  key: string;
  contentType: string;
  fileSizeBytes: number;
  expiresInSeconds?: number;
}

export async function createPresignedUploadUrl(
  input: PresignedUploadInput,
): Promise<string> {
  const command = new PutObjectCommand({
    Bucket: config.aws.s3Bucket,
    Key: input.key,
    ContentType: input.contentType,
    ContentLength: input.fileSizeBytes,
  });

  return getSignedUrl(s3Client, command, {
    expiresIn: input.expiresInSeconds ?? DEFAULT_UPLOAD_EXPIRY_SECONDS,
  });
}

export async function deleteS3Object(s3Key: string): Promise<void> {
  if (!config.aws.s3Bucket) {
    return;
  }

  const command = new DeleteObjectCommand({
    Bucket: config.aws.s3Bucket,
    Key: s3Key,
  });

  await s3Client.send(command);
}
