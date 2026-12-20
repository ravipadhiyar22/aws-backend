import { config } from '../config/env.js';

export function buildPublicImageUrl(s3Key: string): string | null {
  const configuredDomain = config.aws.cloudFrontUrl.trim().replace(/\/$/, '');
  if (!configuredDomain) {
    return null;
  }

  const hasProtocol =
    configuredDomain.startsWith('http://') ||
    configuredDomain.startsWith('https://');
  const baseUrl = hasProtocol
    ? configuredDomain
    : `https://${configuredDomain}`;

  return `${baseUrl}/${s3Key}`;
}
