import { Request, Response } from 'express';
import { ProductService, CategoryService } from './ProductService';

const productService = new ProductService();
const categoryService = new CategoryService();

export class ProductController {
  async createProduct(req: Request, res: Response): Promise<void> {
    try {
      const result = await productService.createProduct(req.body);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(201).json(result.data);
    } catch (error) {
      console.error('Create product error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getProduct(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const result = await productService.getProduct(id);

      if (!result.success) {
        res.status(404).json({ error: result.error });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get product error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getProductBySku(req: Request, res: Response): Promise<void> {
    try {
      const { sku } = req.params;
      const result = await productService.getProductBySku(sku);

      if (!result.success) {
        res.status(404).json({ error: result.error });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get product by SKU error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async updateProduct(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const result = await productService.updateProduct(id, req.body);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Update product error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async deleteProduct(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const result = await productService.deleteProduct(id);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(200).json({ message: 'Product deleted successfully' });
    } catch (error) {
      console.error('Delete product error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async listProducts(req: Request, res: Response): Promise<void> {
    try {
      const limit = parseInt(req.query.limit as string) || '100';
      const offset = parseInt(req.query.offset as string) || '0';
      const activeOnly = req.query.active !== 'false';

      const result = await productService.listProducts(Number(limit), Number(offset), activeOnly);

      res.status(200).json(result.data);
    } catch (error) {
      console.error('List products error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async searchProducts(req: Request, res: Response): Promise<void> {
    try {
      const { q } = req.query;
      const limit = parseInt(req.query.limit as string) || 50;

      if (!q || typeof q !== 'string') {
        res.status(400).json({ error: 'Search query is required' });
        return;
      }

      const result = await productService.searchProducts(q, limit);

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Search products error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async filterProducts(req: Request, res: Response): Promise<void> {
    try {
      const filter = {
        categoryId: req.query.categoryId as string,
        minPrice: req.query.minPrice ? Number(req.query.minPrice) : undefined,
        maxPrice: req.query.maxPrice ? Number(req.query.maxPrice) : undefined,
        inStock: req.query.inStock === 'true',
        active: req.query.active !== 'false',
        featured: req.query.featured === 'true',
        tags: req.query.tags ? (req.query.tags as string).split(',') : undefined,
        search: req.query.search as string,
      };

      const page = parseInt(req.query.page as string) || 1;
      const pageSize = parseInt(req.query.pageSize as string) || 20;
      const sortBy = req.query.sortBy as string;
      const sortOrder = req.query.sortOrder as string;

      const result = await productService.filterProducts(filter, page, pageSize, sortBy, sortOrder);

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Filter products error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getFeaturedProducts(req: Request, res: Response): Promise<void> {
    try {
      const limit = parseInt(req.query.limit as string) || 10;
      const result = await productService.getFeaturedProducts(limit);

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get featured products error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getLowStockProducts(req: Request, res: Response): Promise<void> {
    try {
      const threshold = parseInt(req.query.threshold as string) || 10;
      const result = await productService.getLowStockProducts(threshold);

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get low stock products error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async adjustStock(req: Request, res: Response): Promise<void> {
    try {
      const result = await productService.adjustStock(req.body);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Adjust stock error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async reserveStock(req: Request, res: Response): Promise<void> {
    try {
      const { productId } = req.params;
      const { quantity } = req.body;

      const result = await productService.reserveStock(productId, quantity);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Reserve stock error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getSimilarProducts(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const limit = parseInt(req.query.limit as string) || 10;

      const result = await productService.getSimilarProducts(id, limit);

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get similar products error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getAutocompleteSuggestions(req: Request, res: Response): Promise<void> {
    try {
      const { q } = req.query;
      const limit = parseInt(req.query.limit as string) || 10;

      if (!q || typeof q !== 'string') {
        res.status(400).json({ error: 'Search query is required' });
        return;
      }

      const result = await productService.getAutocompleteSuggestions(q, limit);

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get autocomplete suggestions error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
}

export class CategoryController {
  async createCategory(req: Request, res: Response): Promise<void> {
    try {
      const result = await categoryService.createCategory(req.body);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(201).json(result.data);
    } catch (error) {
      console.error('Create category error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getCategory(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const result = await categoryService.getCategory(id);

      if (!result.success) {
        res.status(404).json({ error: result.error });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get category error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getCategoryBySlug(req: Request, res: Response): Promise<void> {
    try {
      const { slug } = req.params;
      const result = await categoryService.getCategoryBySlug(slug);

      if (!result.success) {
        res.status(404).json({ error: result.error });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get category by slug error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async updateCategory(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const result = await categoryService.updateCategory(id, req.body);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Update category error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async deleteCategory(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const result = await categoryService.deleteCategory(id);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.status(200).json({ message: 'Category deleted successfully' });
    } catch (error) {
      console.error('Delete category error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async listCategories(req: Request, res: Response): Promise<void> {
    try {
      const includeInactive = req.query.inactive === 'true';
      const result = await categoryService.listCategories(includeInactive);

      res.status(200).json(result.data);
    } catch (error) {
      console.error('List categories error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getCategoryTree(req: Request, res: Response): Promise<void> {
    try {
      const result = await categoryService.getCategoryTree();

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get category tree error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getCategoryPath(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const result = await categoryService.getCategoryPath(id);

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get category path error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getCategoryProducts(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const limit = parseInt(req.query.limit as string) || 50;
      const offset = parseInt(req.query.offset as string) || 0;

      const result = await categoryService.getCategoryProducts(id, limit, offset);

      res.status(200).json(result.data);
    } catch (error) {
      console.error('Get category products error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
}

export default new ProductController();
