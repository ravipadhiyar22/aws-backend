import crypto from 'node:crypto';
import { logger } from '../config/logger.js';
import { executeQuery } from '../db/query.js';
import { deleteS3Object } from '../lib/s3.js';
import { buildPublicImageUrl } from '../lib/storageUrls.js';
import {
  ProductImage,
  ProductRecord,
  ProductWithImages,
} from '../types/models.js';
import {
  CreateProductInput,
  MAX_IMAGES_PER_PRODUCT,
  UpdateProductInput,
} from '../validators/productValidators.js';

interface RawProductImageRow {
  id: number;
  product_id?: number;
  s3_key: string;
  position: number;
}

function mapProductImageRow(imageRow: RawProductImageRow): ProductImage {
  return {
    id: imageRow.id,
    s3Key: imageRow.s3_key,
    url: buildPublicImageUrl(imageRow.s3_key),
    position: imageRow.position,
  };
}

function generateProductSlug(productName: string): string {
  const normalizedBase = productName
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  const uniqueSuffix = crypto.randomBytes(2).toString('hex');
  return normalizedBase ? `${normalizedBase}-${uniqueSuffix}` : uniqueSuffix;
}

async function fetchImagesGroupedByProductId(
  productIds: number[],
): Promise<Map<number, ProductImage[]>> {
  const imagesByProductId = new Map<number, ProductImage[]>();

  if (productIds.length === 0) {
    return imagesByProductId;
  }

  const imagesResult = await executeQuery<RawProductImageRow>(
    'products.fetch_images_batch',
    `SELECT id, product_id, s3_key, position
     FROM product_images
     WHERE product_id = ANY($1)
     ORDER BY position ASC, id ASC`,
    [productIds],
  );

  for (const imageRow of imagesResult.rows) {
    const productId = imageRow.product_id as number;
    const productImages = imagesByProductId.get(productId) ?? [];
    productImages.push(mapProductImageRow(imageRow));
    imagesByProductId.set(productId, productImages);
  }

  return imagesByProductId;
}

export async function listActiveProducts(pagination: {
  page: number;
  limit: number;
  offset: number;
}): Promise<{
  products: ProductWithImages[];
  page: number;
  limit: number;
  total: number;
}> {
  const countResult = await executeQuery<{ total: number }>(
    'products.count_active',
    'SELECT COUNT(*)::int AS total FROM products WHERE is_active = true',
  );
  const totalCount = countResult.rows[0].total;

  const productsResult = await executeQuery<ProductRecord>(
    'products.list_active',
    `SELECT id, name, slug, description, price_cents, is_active, created_at, updated_at
     FROM products
     WHERE is_active = true
     ORDER BY created_at DESC
     LIMIT $1 OFFSET $2`,
    [pagination.limit, pagination.offset],
  );

  const productRows = productsResult.rows;
  const productIds = productRows.map((productRow) => productRow.id);
  const imagesByProductId = await fetchImagesGroupedByProductId(productIds);

  const products: ProductWithImages[] = productRows.map((productRow) => ({
    ...productRow,
    images: imagesByProductId.get(productRow.id) ?? [],
  }));

  return {
    products,
    page: pagination.page,
    limit: pagination.limit,
    total: totalCount,
  };
}

export async function getActiveProductBySlug(
  slug: string,
): Promise<ProductWithImages | null> {
  const productResult = await executeQuery<ProductRecord>(
    'products.get_by_slug',
    `SELECT id, name, slug, description, price_cents, is_active, created_at, updated_at
     FROM products
     WHERE slug = $1 AND is_active = true`,
    [slug],
  );

  if (productResult.rowCount === 0) {
    return null;
  }

  const productRow = productResult.rows[0];
  const imagesResult = await executeQuery<RawProductImageRow>(
    'products.get_images_for_product',
    `SELECT id, s3_key, position
     FROM product_images
     WHERE product_id = $1
     ORDER BY position ASC, id ASC`,
    [productRow.id],
  );

  const images = imagesResult.rows.map(mapProductImageRow);

  return {
    ...productRow,
    images,
  };
}

export async function createProduct(
  input: CreateProductInput,
): Promise<ProductWithImages> {
  const slug = generateProductSlug(input.name);

  const productResult = await executeQuery<ProductRecord>(
    'products.create',
    `INSERT INTO products (name, slug, description, price_cents)
     VALUES ($1, $2, $3, $4)
     RETURNING id, name, slug, description, price_cents, is_active, created_at, updated_at`,
    [input.name, slug, input.description, input.priceCents],
  );

  const productRow = productResult.rows[0];
  const imageKeys = input.imageKeys ?? [];
  const createdImages: ProductImage[] = [];

  for (let position = 0; position < imageKeys.length; position += 1) {
    const imageInsertResult = await executeQuery<RawProductImageRow>(
      'products.create_image',
      `INSERT INTO product_images (product_id, s3_key, position)
       VALUES ($1, $2, $3)
       RETURNING id, s3_key, position`,
      [productRow.id, imageKeys[position], position],
    );
    createdImages.push(mapProductImageRow(imageInsertResult.rows[0]));
  }

  return {
    ...productRow,
    images: createdImages,
  };
}

export async function updateProductById(
  productId: number,
  changes: UpdateProductInput,
): Promise<ProductRecord | null> {
  const existingResult = await executeQuery<
    Pick<
      ProductRecord,
      'id' | 'name' | 'description' | 'price_cents' | 'is_active'
    >
  >(
    'products.find_for_update',
    'SELECT id, name, description, price_cents, is_active FROM products WHERE id = $1',
    [productId],
  );

  if (existingResult.rowCount === 0) {
    return null;
  }

  const existingProduct = existingResult.rows[0];
  const updatedResult = await executeQuery<ProductRecord>(
    'products.update',
    `UPDATE products
     SET name = $1, description = $2, price_cents = $3, is_active = $4, updated_at = NOW()
     WHERE id = $5
     RETURNING id, name, slug, description, price_cents, is_active, created_at, updated_at`,
    [
      changes.name ?? existingProduct.name,
      changes.description ?? existingProduct.description,
      changes.priceCents ?? existingProduct.price_cents,
      changes.isActive ?? existingProduct.is_active,
      productId,
    ],
  );

  return updatedResult.rows[0];
}

export async function deactivateProductById(
  productId: number,
): Promise<boolean> {
  // Soft delete keeps the database row and S3 objects intact so the product can be reactivated.
  const updateResult = await executeQuery<{ id: number }>(
    'products.deactivate',
    `UPDATE products
     SET is_active = false, updated_at = NOW()
     WHERE id = $1 AND is_active = true
     RETURNING id`,
    [productId],
  );

  return (updateResult.rowCount ?? 0) > 0;
}

export async function addImageToProduct(
  productId: number,
  s3Key: string,
): Promise<
  | { status: 'created'; image: ProductImage }
  | { status: 'not_found' }
  | { status: 'limit_reached' }
> {
  const productCheckResult = await executeQuery<{ id: number }>(
    'products.check_exists',
    'SELECT id FROM products WHERE id = $1',
    [productId],
  );
  if (productCheckResult.rowCount === 0) {
    return { status: 'not_found' };
  }

  const imageCountResult = await executeQuery<{ count: number }>(
    'products.count_images',
    'SELECT COUNT(*)::int AS count FROM product_images WHERE product_id = $1',
    [productId],
  );
  const currentImageCount = imageCountResult.rows[0].count;

  if (currentImageCount >= MAX_IMAGES_PER_PRODUCT) {
    return { status: 'limit_reached' };
  }

  const insertResult = await executeQuery<RawProductImageRow>(
    'products.add_image',
    `INSERT INTO product_images (product_id, s3_key, position)
     VALUES ($1, $2, $3)
     RETURNING id, s3_key, position`,
    [productId, s3Key, currentImageCount],
  );

  return {
    status: 'created',
    image: mapProductImageRow(insertResult.rows[0]),
  };
}

export async function removeImageFromProduct(
  productId: number,
  imageId: number,
): Promise<boolean> {
  const deleteResult = await executeQuery<{ id: number; s3_key: string }>(
    'products.remove_image',
    'DELETE FROM product_images WHERE id = $1 AND product_id = $2 RETURNING id, s3_key',
    [imageId, productId],
  );

  if (deleteResult.rowCount === 0) {
    return false;
  }

  const removedS3Key = deleteResult.rows[0].s3_key;

  // Delete from S3 after removing the DB row so we never leave a broken image URL in Postgres.
  try {
    await deleteS3Object(removedS3Key);
  } catch (s3Error) {
    logger.error(
      { err: s3Error, s3Key: removedS3Key, productId, imageId },
      'Failed to delete removed image from S3',
    );
  }

  return true;
}
