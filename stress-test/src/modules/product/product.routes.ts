import { Router } from 'express';
import { ProductController, CategoryController } from './ProductController';
import { authenticate, authorize } from '../../middleware/auth';

const router = Router();
const productController = new ProductController();
const categoryController = new CategoryController();

router.post('/products', authenticate, authorize('admin'), productController.createProduct.bind(productController));
router.get('/products', productController.listProducts.bind(productController));
router.get('/products/search', productController.searchProducts.bind(productController));
router.get('/products/featured', productController.getFeaturedProducts.bind(productController));
router.get('/products/low-stock', authenticate, authorize('admin'), productController.getLowStockProducts.bind(productController));
router.get('/products/filter', productController.filterProducts.bind(productController));
router.get('/products/autocomplete', productController.getAutocompleteSuggestions.bind(productController));
router.get('/products/:id', productController.getProduct.bind(productController));
router.get('/products/sku/:sku', productController.getProductBySku.bind(productController));
router.get('/products/:id/similar', productController.getSimilarProducts.bind(productController));
router.put('/products/:id', authenticate, authorize('admin'), productController.updateProduct.bind(productController));
router.delete('/products/:id', authenticate, authorize('admin'), productController.deleteProduct.bind(productController));
router.post('/products/stock/adjust', authenticate, authorize('admin'), productController.adjustStock.bind(productController));
router.post('/products/:productId/reserve', authenticate, productController.reserveStock.bind(productController));

router.post('/categories', authenticate, authorize('admin'), categoryController.createCategory.bind(categoryController));
router.get('/categories', categoryController.listCategories.bind(categoryController));
router.get('/categories/tree', categoryController.getCategoryTree.bind(categoryController));
router.get('/categories/:id', categoryController.getCategory.bind(categoryController));
router.get('/categories/slug/:slug', categoryController.getCategoryBySlug.bind(categoryController));
router.get('/categories/:id/path', categoryController.getCategoryPath.bind(categoryController));
router.get('/categories/:id/products', categoryController.getCategoryProducts.bind(categoryController));
router.put('/categories/:id', authenticate, authorize('admin'), categoryController.updateCategory.bind(categoryController));
router.delete('/categories/:id', authenticate, authorize('admin'), categoryController.deleteCategory.bind(categoryController));

export default router;
