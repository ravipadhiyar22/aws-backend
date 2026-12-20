import { z } from 'zod';

export const MAX_IMAGES_PER_PRODUCT = 5;
export const DEFAULT_PRODUCTS_PAGE = 1;
export const DEFAULT_PRODUCTS_LIMIT = 10;
export const MAX_PRODUCTS_LIMIT = 50;

export const createProductSchema = z.object({
  name: z.string().trim().min(1).max(150),
  description: z.string().max(2000).default(''),
  priceCents: z.number().int().min(0),
  imageKeys: z
    .array(z.string().trim().min(1))
    .max(MAX_IMAGES_PER_PRODUCT)
    .optional(),
});

export const updateProductSchema = z.object({
  name: z.string().trim().min(1).max(150).optional(),
  description: z.string().max(2000).optional(),
  priceCents: z.number().int().min(0).optional(),
  isActive: z.boolean().optional(),
});

export const addProductImageSchema = z.object({
  s3Key: z.string().trim().min(1),
});

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;

export function parsePositiveIntegerId(rawValue: unknown): number | null {
  const parsedId = Number(rawValue);
  if (!Number.isInteger(parsedId) || parsedId <= 0) {
    return null;
  }
  return parsedId;
}

export function parsePaginationQuery(
  rawPage: unknown,
  rawLimit: unknown,
): {
  page: number;
  limit: number;
  offset: number;
} {
  const page = Math.max(
    DEFAULT_PRODUCTS_PAGE,
    Number(rawPage) || DEFAULT_PRODUCTS_PAGE,
  );
  const limit = Math.min(
    MAX_PRODUCTS_LIMIT,
    Math.max(1, Number(rawLimit) || DEFAULT_PRODUCTS_LIMIT),
  );
  const offset = (page - 1) * limit;

  return { page, limit, offset };
}
