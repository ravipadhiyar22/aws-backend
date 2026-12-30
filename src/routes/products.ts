import { Router } from 'express';
import {
  addProductImageHandler,
  createProductHandler,
  deleteProductHandler,
  getProductBySlug,
  listProducts,
  removeProductImageHandler,
  updateProductHandler,
} from '../controllers/productController.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import {
  productWriteRateLimiter,
  publicReadRateLimiter,
} from '../middleware/rateLimiter.js';

export const productsRouter = Router();

productsRouter.get('/', publicReadRateLimiter, listProducts);
productsRouter.get('/:slug', publicReadRateLimiter, getProductBySlug);

productsRouter.post(
  '/',
  requireAuth,
  requireAdmin,
  productWriteRateLimiter,
  createProductHandler,
);
productsRouter.patch(
  '/:id',
  requireAuth,
  requireAdmin,
  productWriteRateLimiter,
  updateProductHandler,
);
productsRouter.delete(
  '/:id',
  requireAuth,
  requireAdmin,
  productWriteRateLimiter,
  deleteProductHandler,
);
productsRouter.post(
  '/:id/images',
  requireAuth,
  requireAdmin,
  productWriteRateLimiter,
  addProductImageHandler,
);
productsRouter.delete(
  '/:id/images/:imageId',
  requireAuth,
  requireAdmin,
  productWriteRateLimiter,
  removeProductImageHandler,
);
