import { NextFunction, Request, Response, Router } from 'express';
import { logAuditEvent } from '../config/logger.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { productWriteRateLimiter } from '../middleware/rateLimiter.js';
import {
  addImageToProduct,
  createProduct,
  deactivateProductById,
  getActiveProductBySlug,
  listActiveProducts,
  removeImageFromProduct,
  updateProductById,
} from '../services/productService.js';
import {
  MAX_IMAGES_PER_PRODUCT,
  addProductImageSchema,
  createProductSchema,
  parsePaginationQuery,
  parsePositiveIntegerId,
  updateProductSchema,
} from '../validators/productValidators.js';

export const productsRouter = Router();

productsRouter.get(
  '/',
  async (
    request: Request,
    response: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const pagination = parsePaginationQuery(
        request.query.page,
        request.query.limit,
      );
      const productPage = await listActiveProducts(pagination);
      response.json(productPage);
    } catch (error) {
      next(error);
    }
  },
);

productsRouter.get(
  '/:slug',
  async (
    request: Request,
    response: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const slug = String(request.params.slug);
      const product = await getActiveProductBySlug(slug);

      if (!product) {
        response.status(404).json({ error: 'Product not found' });
        return;
      }

      response.json({ product });
    } catch (error) {
      next(error);
    }
  },
);

productsRouter.post(
  '/',
  requireAuth,
  requireAdmin,
  productWriteRateLimiter,
  async (
    request: Request,
    response: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const parsedBody = createProductSchema.safeParse(request.body);
      if (!parsedBody.success) {
        response.status(400).json({
          error: 'Invalid product data',
          details: parsedBody.error.flatten().fieldErrors,
        });
        return;
      }

      const product = await createProduct(parsedBody.data);

      logAuditEvent('info', 'product.created', {
        reqId: request.id ? String(request.id) : undefined,
        userId: request.user?.id,
        productId: product.id,
      });

      response.status(201).json({ product });
    } catch (error) {
      next(error);
    }
  },
);

productsRouter.patch(
  '/:id',
  requireAuth,
  requireAdmin,
  productWriteRateLimiter,
  async (
    request: Request,
    response: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const productId = parsePositiveIntegerId(request.params.id);
      if (productId === null) {
        response.status(400).json({ error: 'Invalid product ID' });
        return;
      }

      const parsedBody = updateProductSchema.safeParse(request.body);
      if (!parsedBody.success) {
        response.status(400).json({ error: 'Invalid update data' });
        return;
      }

      const updatedProduct = await updateProductById(
        productId,
        parsedBody.data,
      );
      if (!updatedProduct) {
        response.status(404).json({ error: 'Product not found' });
        return;
      }

      logAuditEvent('info', 'product.updated', {
        reqId: request.id ? String(request.id) : undefined,
        userId: request.user?.id,
        productId,
      });

      response.json({ product: updatedProduct });
    } catch (error) {
      next(error);
    }
  },
);

productsRouter.delete(
  '/:id',
  requireAuth,
  requireAdmin,
  productWriteRateLimiter,
  async (
    request: Request,
    response: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const productId = parsePositiveIntegerId(request.params.id);
      if (productId === null) {
        response.status(400).json({ error: 'Invalid product ID' });
        return;
      }

      const wasDeactivated = await deactivateProductById(productId);
      if (!wasDeactivated) {
        response.status(404).json({ error: 'Product not found' });
        return;
      }

      logAuditEvent('info', 'product.deleted', {
        reqId: request.id ? String(request.id) : undefined,
        userId: request.user?.id,
        productId,
      });

      response.json({ message: 'Product deleted' });
    } catch (error) {
      next(error);
    }
  },
);

productsRouter.post(
  '/:id/images',
  requireAuth,
  requireAdmin,
  productWriteRateLimiter,
  async (
    request: Request,
    response: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const productId = parsePositiveIntegerId(request.params.id);
      if (productId === null) {
        response.status(400).json({ error: 'Invalid product ID' });
        return;
      }

      const parsedBody = addProductImageSchema.safeParse(request.body);
      if (!parsedBody.success) {
        response.status(400).json({ error: 's3Key is required' });
        return;
      }

      const result = await addImageToProduct(productId, parsedBody.data.s3Key);
      if (result.status === 'not_found') {
        response.status(404).json({ error: 'Product not found' });
        return;
      }
      if (result.status === 'limit_reached') {
        response.status(400).json({
          error: `A product can have at most ${MAX_IMAGES_PER_PRODUCT} images`,
        });
        return;
      }

      logAuditEvent('info', 'product.image.added', {
        reqId: request.id ? String(request.id) : undefined,
        userId: request.user?.id,
        productId,
        imageId: result.image.id,
      });

      response.status(201).json({ image: result.image });
    } catch (error) {
      next(error);
    }
  },
);

productsRouter.delete(
  '/:id/images/:imageId',
  requireAuth,
  requireAdmin,
  productWriteRateLimiter,
  async (
    request: Request,
    response: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const productId = parsePositiveIntegerId(request.params.id);
      const imageId = parsePositiveIntegerId(request.params.imageId);
      if (productId === null || imageId === null) {
        response.status(400).json({ error: 'Invalid ID' });
        return;
      }

      const wasRemoved = await removeImageFromProduct(productId, imageId);
      if (!wasRemoved) {
        response.status(404).json({ error: 'Image not found' });
        return;
      }

      logAuditEvent('info', 'product.image.removed', {
        reqId: request.id ? String(request.id) : undefined,
        userId: request.user?.id,
        productId,
        imageId,
      });

      response.json({ message: 'Image removed' });
    } catch (error) {
      next(error);
    }
  },
);
