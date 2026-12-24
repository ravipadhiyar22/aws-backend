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

export const productsRouter = Router();

productsRouter.get('/', listProducts);
productsRouter.get('/:slug', getProductBySlug);

productsRouter.post('/', requireAuth, requireAdmin, createProductHandler);
productsRouter.patch('/:id', requireAuth, requireAdmin, updateProductHandler);
productsRouter.delete('/:id', requireAuth, requireAdmin, deleteProductHandler);
productsRouter.post(
  '/:id/images',
  requireAuth,
  requireAdmin,
  addProductImageHandler,
);
productsRouter.delete(
  '/:id/images/:imageId',
  requireAuth,
  requireAdmin,
  removeProductImageHandler,
);
