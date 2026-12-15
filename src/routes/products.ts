import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { config } from '../config.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';

export const productsRouter = Router();

const createProductSchema = z.object({
  name: z.string().min(1).max(150),
  description: z.string().max(2000).default(''),
  priceCents: z.number().int().min(0),
  imageKeys: z.array(z.string().min(1)).max(5).optional(),
});

const updateProductSchema = z.object({
  name: z.string().min(1).max(150).optional(),
  description: z.string().max(2000).optional(),
  priceCents: z.number().int().min(0).optional(),
  isActive: z.boolean().optional(),
});

const addImageSchema = z.object({
  s3Key: z.string().min(1),
});

function makeSlug(name: string): string {
  const base = name.toLowerCase().trim().split(' ').filter(Boolean).join('-');
  const suffix = Math.random().toString(36).slice(2, 6);
  return `${base}-${suffix}`;
}

function buildImageUrl(s3Key: string): string | null {
  if (!config.CLOUDFRONT_URL) return null;
  const raw = config.CLOUDFRONT_URL.trim().replace(/\/$/, '');
  const base = raw.startsWith('http://') || raw.startsWith('https://') ? raw : `https://${raw}`;
  return `${base}/${s3Key}`;
}

productsRouter.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));
    const offset = (page - 1) * limit;

    const countResult = await pool.query(
      'SELECT COUNT(*)::int AS total FROM products WHERE is_active = true',
    );
    const total: number = countResult.rows[0].total;

    const productsResult = await pool.query(
      `SELECT id, name, slug, description, price_cents, is_active, created_at, updated_at
       FROM products
       WHERE is_active = true
       ORDER BY created_at DESC
       LIMIT $1 OFFSET $2`,
      [limit, offset],
    );

    const productIds = productsResult.rows.map((p) => p.id);
    const imagesByProduct = new Map<number, Array<{ id: number; s3Key: string; url: string | null; position: number }>>();

    if (productIds.length > 0) {
      const imagesResult = await pool.query(
        `SELECT id, product_id, s3_key, position
         FROM product_images
         WHERE product_id = ANY($1)
         ORDER BY position ASC, id ASC`,
        [productIds],
      );

      const resolvedImages = await Promise.all(
        imagesResult.rows.map(async (img) => ({
          productId: img.product_id as number,
          id: img.id as number,
          s3Key: img.s3_key as string,
          url: await buildImageUrl(img.s3_key),
          position: img.position as number,
        })),
      );

      for (const img of resolvedImages) {
        const list = imagesByProduct.get(img.productId) ?? [];
        list.push({
          id: img.id,
          s3Key: img.s3Key,
          url: img.url,
          position: img.position,
        });
        imagesByProduct.set(img.productId, list);
      }
    }

    const products = productsResult.rows.map((p) => ({
      ...p,
      images: imagesByProduct.get(p.id) ?? [],
    }));

    res.json({ products, page, limit, total });
  } catch (err) {
    next(err);
  }
});

productsRouter.get('/:slug', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await pool.query(
      `SELECT id, name, slug, description, price_cents, is_active, created_at, updated_at
       FROM products
       WHERE slug = $1 AND is_active = true`,
      [req.params.slug],
    );

    if (result.rowCount === 0) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }

    const product = result.rows[0];
    const imagesResult = await pool.query(
      `SELECT id, s3_key, position
       FROM product_images
       WHERE product_id = $1
       ORDER BY position ASC, id ASC`,
      [product.id],
    );

    const images = await Promise.all(
      imagesResult.rows.map(async (img) => ({
        id: img.id,
        s3Key: img.s3_key,
        url: await buildImageUrl(img.s3_key),
        position: img.position,
      })),
    );

    res.json({
      product: {
        ...product,
        images,
      },
    });
  } catch (err) {
    next(err);
  }
});

productsRouter.post('/', requireAuth, requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = createProductSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid product data', details: parsed.error.flatten().fieldErrors });
      return;
    }

    const { name, description, priceCents, imageKeys } = parsed.data;
    const slug = makeSlug(name);

    const productResult = await pool.query(
      `INSERT INTO products (name, slug, description, price_cents)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, slug, description, price_cents, is_active, created_at, updated_at`,
      [name.trim(), slug, description, priceCents],
    );

    const product = productResult.rows[0];
    const images = imageKeys?.length
      ? await Promise.all(
          imageKeys.map(async (key, i) => {
            const imgRes = await pool.query(
              `INSERT INTO product_images (product_id, s3_key, position)
               VALUES ($1, $2, $3)
               RETURNING id, s3_key, position`,
              [product.id, key, i],
            );
            const img = imgRes.rows[0];
            return {
              id: img.id,
              s3Key: img.s3_key,
              url: await buildImageUrl(img.s3_key),
              position: img.position,
            };
          }),
        )
      : [];

    res.status(201).json({ product: { ...product, images } });
  } catch (err) {
    next(err);
  }
});

productsRouter.patch('/:id', requireAuth, requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid product ID' });
      return;
    }

    const parsed = updateProductSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid update data' });
      return;
    }

    const existing = await pool.query(
      'SELECT id, name, description, price_cents, is_active FROM products WHERE id = $1',
      [id],
    );
    if (existing.rowCount === 0) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }

    const current = existing.rows[0];
    const name = parsed.data.name ?? current.name;
    const description = parsed.data.description ?? current.description;
    const priceCents = parsed.data.priceCents ?? current.price_cents;
    const isActive = parsed.data.isActive ?? current.is_active;

    const updated = await pool.query(
      `UPDATE products
       SET name = $1, description = $2, price_cents = $3, is_active = $4, updated_at = NOW()
       WHERE id = $5
       RETURNING id, name, slug, description, price_cents, is_active, created_at, updated_at`,
      [name, description, priceCents, isActive, id],
    );

    res.json({ product: updated.rows[0] });
  } catch (err) {
    next(err);
  }
});

productsRouter.delete('/:id', requireAuth, requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid product ID' });
      return;
    }

    const result = await pool.query(
      `UPDATE products
       SET is_active = false, updated_at = NOW()
       WHERE id = $1 AND is_active = true
       RETURNING id`,
      [id],
    );

    if (result.rowCount === 0) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }

    res.json({ message: 'Product deleted' });
  } catch (err) {
    next(err);
  }
});

productsRouter.post('/:id/images', requireAuth, requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const productId = Number(req.params.id);
    if (!Number.isInteger(productId) || productId <= 0) {
      res.status(400).json({ error: 'Invalid product ID' });
      return;
    }

    const parsed = addImageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 's3Key is required' });
      return;
    }

    const productCheck = await pool.query('SELECT id FROM products WHERE id = $1', [productId]);
    if (productCheck.rowCount === 0) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }

    const countRes = await pool.query(
      'SELECT COUNT(*)::int AS count FROM product_images WHERE product_id = $1',
      [productId],
    );
    const count: number = countRes.rows[0].count;
    if (count >= 5) {
      res.status(400).json({ error: 'A product can have at most 5 images' });
      return;
    }

    const inserted = await pool.query(
      `INSERT INTO product_images (product_id, s3_key, position)
       VALUES ($1, $2, $3)
       RETURNING id, s3_key, position`,
      [productId, parsed.data.s3Key, count],
    );

    const img = inserted.rows[0];
    res.status(201).json({
      image: {
        id: img.id,
        s3Key: img.s3_key,
        url: await buildImageUrl(img.s3_key),
        position: img.position,
      },
    });
  } catch (err) {
    next(err);
  }
});

productsRouter.delete(
  '/:id/images/:imageId',
  requireAuth,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const productId = Number(req.params.id);
      const imageId = Number(req.params.imageId);
      if (!Number.isInteger(productId) || !Number.isInteger(imageId)) {
        res.status(400).json({ error: 'Invalid ID' });
        return;
      }

      const deleted = await pool.query(
        'DELETE FROM product_images WHERE id = $1 AND product_id = $2 RETURNING id',
        [imageId, productId],
      );

      if (deleted.rowCount === 0) {
        res.status(404).json({ error: 'Image not found' });
        return;
      }

      res.json({ message: 'Image removed' });
    } catch (err) {
      next(err);
    }
  },
);
