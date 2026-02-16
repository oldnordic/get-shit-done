import { ProductRepository } from './ProductRepository';
import { CategoryRepository } from './CategoryRepository';
import { ProductSearch } from './ProductSearch';
import { ProductFilter } from './ProductFilter';
import {
  Product,
  CreateProductDto,
  UpdateProductDto,
  ProductFilter as ProductFilterDto,
  StockAdjustment,
} from './Product';
import { CreateCategoryDto, UpdateCategoryDto, CategoryTree } from './Category';

export interface ServiceResult<T = any> {
  success: boolean;
  data?: T;
  error?: string;
}

export class ProductService {
  private productRepository = new ProductRepository();
  private categoryRepository = new CategoryRepository();
  private productSearch = new ProductSearch();
  private productFilter = new ProductFilter();

  async createProduct(dto: CreateProductDto): Promise<ServiceResult<Product>> {
    const skuExists = await this.productRepository.existsBySku(dto.sku);
    if (skuExists) {
      return { success: false, error: 'Product with this SKU already exists' };
    }

    const category = await this.categoryRepository.findById(dto.categoryId);
    if (!category) {
      return { success: false, error: 'Category not found' };
    }

    if (dto.price < 0) {
      return { success: false, error: 'Price cannot be negative' };
    }

    const product = await this.productRepository.create(dto);
    return { success: true, data: product };
  }

  async getProduct(id: string): Promise<ServiceResult<Product>> {
    const product = await this.productRepository.findById(id);
    if (!product) {
      return { success: false, error: 'Product not found' };
    }
    return { success: true, data: product };
  }

  async getProductBySku(sku: string): Promise<ServiceResult<Product>> {
    const product = await this.productRepository.findBySku(sku);
    if (!product) {
      return { success: false, error: 'Product not found' };
    }
    return { success: true, data: product };
  }

  async updateProduct(id: string, dto: UpdateProductDto): Promise<ServiceResult<Product>> {
    const existing = await this.productRepository.findById(id);
    if (!existing) {
      return { success: false, error: 'Product not found' };
    }

    if (dto.sku && dto.sku !== existing.sku) {
      const skuExists = await this.productRepository.existsBySku(dto.sku);
      if (skuExists) {
        return { success: false, error: 'Product with this SKU already exists' };
      }
    }

    if (dto.categoryId) {
      const category = await this.categoryRepository.findById(dto.categoryId);
      if (!category) {
        return { success: false, error: 'Category not found' };
      }
    }

    if (dto.price !== undefined && dto.price < 0) {
      return { success: false, error: 'Price cannot be negative' };
    }

    const product = await this.productRepository.update(id, dto);
    return { success: true, data: product! };
  }

  async deleteProduct(id: string): Promise<ServiceResult> {
    const product = await this.productRepository.findById(id);
    if (!product) {
      return { success: false, error: 'Product not found' };
    }

    const deleted = await this.productRepository.delete(id);
    if (!deleted) {
      return { success: false, error: 'Failed to delete product' };
    }

    return { success: true };
  }

  async listProducts(
    limit: number = 100,
    offset: number = 0,
    activeOnly: boolean = true
  ): Promise<ServiceResult<Product[]>> {
    let products = await this.productRepository.findAll(limit, offset);

    if (activeOnly) {
      products = products.filter(p => p.active);
    }

    return { success: true, data: products };
  }

  async searchProducts(query: string, limit: number = 50): Promise<ServiceResult<Product[]>> {
    const results = await this.productSearch.search(query, limit);
    const products = results.map(r => ({
      id: r.id,
      name: r.name,
      description: r.description,
      price: r.price,
      sku: r.sku,
      categoryId: r.categoryId,
      images: r.images,
      stock: r.stock,
      reserved: r.reserved,
      available: r.available,
      active: r.active,
      featured: r.featured,
      attributes: r.attributes,
      tags: r.tags,
      weight: r.weight,
      dimensions: r.dimensions,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));

    return { success: true, data: products };
  }

  async filterProducts(
    filter: ProductFilterDto,
    page: number = 1,
    pageSize: number = 20,
    sortBy?: string,
    sortOrder?: string
  ): Promise<ServiceResult<any>> {
    const result = await this.productFilter.filter(filter, { page, pageSize, sortBy, sortBy });
    return { success: true, data: result };
  }

  async getFeaturedProducts(limit: number = 10): Promise<ServiceResult<Product[]>> {
    const products = await this.productRepository.getFeaturedProducts(limit);
    return { success: true, data: products };
  }

  async getLowStockProducts(threshold: number = 10): Promise<ServiceResult<Product[]>> {
    const products = await this.productRepository.getLowStockProducts(threshold);
    return { success: true, data: products };
  }

  async adjustStock(adjustment: StockAdjustment): Promise<ServiceResult<Product>> {
    const product = await this.productRepository.findById(adjustment.productId);
    if (!product) {
      return { success: false, error: 'Product not found' };
    }

    const updated = await this.productRepository.updateStock(adjustment.productId, adjustment.quantity);
    if (!updated) {
      return { success: false, error: 'Failed to adjust stock' };
    }

    const updatedProduct = await this.productRepository.findById(adjustment.productId);
    return { success: true, data: updatedProduct! };
  }

  async reserveStock(productId: string, quantity: number): Promise<ServiceResult<Product>> {
    const product = await this.productRepository.findById(productId);
    if (!product) {
      return { success: false, error: 'Product not found' };
    }

    if (product.available < quantity) {
      return { success: false, error: 'Insufficient stock available' };
    }

    const reserved = await this.productRepository.reserveStock(productId, quantity);
    if (!reserved) {
      return { success: false, error: 'Failed to reserve stock' };
    }

    const updatedProduct = await this.productRepository.findById(productId);
    return { success: true, data: updatedProduct! };
  }

  async releaseReservedStock(productId: string, quantity: number): Promise<ServiceResult<Product>> {
    const product = await this.productRepository.findById(productId);
    if (!product) {
      return { success: false, error: 'Product not found' };
    }

    const released = await this.productRepository.releaseReservedStock(productId, quantity);
    if (!released) {
      return { success: false, error: 'Failed to release reserved stock' };
    }

    const updatedProduct = await this.productRepository.findById(productId);
    return { success: true, data: updatedProduct! };
  }

  async batchUpdateStock(updates: Array<{ id: string; quantity: number }>): Promise<ServiceResult> {
    const success = await this.productRepository.batchUpdateStock(updates);
    if (!success) {
      return { success: false, error: 'Failed to update stock' };
    }
    return { success: true };
  }

  async getSimilarProducts(productId: string, limit: number = 10): Promise<ServiceResult<Product[]>> {
    const products = await this.productSearch.similarProducts(productId, limit);
    return { success: true, data: products };
  }

  async getAutocompleteSuggestions(query: string, limit: number = 10): Promise<ServiceResult<string[]>> {
    const suggestions = await this.productSearch.autocomplete(query, limit);
    return { success: true, data: suggestions };
  }
}

export class CategoryService {
  private categoryRepository = new CategoryRepository();
  private productRepository = new ProductRepository();

  async createCategory(dto: CreateCategoryDto): Promise<ServiceResult<any>> {
    const slugExists = await this.categoryRepository.existsBySlug(dto.slug || this.generateSlug(dto.name));
    if (slugExists) {
      return { success: false, error: 'Category with this slug already exists' };
    }

    if (dto.parentId) {
      const parent = await this.categoryRepository.findById(dto.parentId);
      if (!parent) {
        return { success: false, error: 'Parent category not found' };
      }
    }

    const category = await this.categoryRepository.create(dto);
    return { success: true, data: category };
  }

  async getCategory(id: string): Promise<ServiceResult<any>> {
    const category = await this.categoryRepository.findById(id);
    if (!category) {
      return { success: false, error: 'Category not found' };
    }
    return { success: true, data: category };
  }

  async getCategoryBySlug(slug: string): Promise<ServiceResult<any>> {
    const category = await this.categoryRepository.findBySlug(slug);
    if (!category) {
      return { success: false, error: 'Category not found' };
    }
    return { success: true, data: category };
  }

  async updateCategory(id: string, dto: UpdateCategoryDto): Promise<ServiceResult<any>> {
    const existing = await this.categoryRepository.findById(id);
    if (!existing) {
      return { success: false, error: 'Category not found' };
    }

    if (dto.slug && dto.slug !== existing.slug) {
      const slugExists = await this.categoryRepository.existsBySlug(dto.slug, id);
      if (slugExists) {
        return { success: false, error: 'Category with this slug already exists' };
      }
    }

    if (dto.parentId !== undefined) {
      if (dto.parentId === id) {
        return { success: false, error: 'Category cannot be its own parent' };
      }

      try {
        await this.categoryRepository.moveCategory(id, dto.parentId);
      } catch (error) {
        return { success: false, error: (error as Error).message };
      }
    }

    const category = await this.categoryRepository.update(id, dto);
    return { success: true, data: category };
  }

  async deleteCategory(id: string): Promise<ServiceResult> {
    try {
      const deleted = await this.categoryRepository.delete(id);
      if (!deleted) {
        return { success: false, error: 'Failed to delete category' };
      }
      return { success: true };
    } catch (error) {
      return { success: false, error: (error as Error).message };
    }
  }

  async listCategories(includeInactive: boolean = false): Promise<ServiceResult<any[]>> {
    const categories = await this.categoryRepository.findAll(includeInactive);
    return { success: true, data: categories };
  }

  async getCategoryTree(): Promise<ServiceResult<CategoryTree[]>> {
    const tree = await this.categoryRepository.buildTree();
    return { success: true, data: tree };
  }

  async getCategoryPath(categoryId: string): Promise<ServiceResult<any[]>> {
    const path = await this.categoryRepository.getPath(categoryId);
    return { success: true, data: path };
  }

  async getCategoryProducts(categoryId: string, limit: number = 50, offset: number = 0): Promise<ServiceResult<any[]>> {
    const products = await this.productRepository.findByCategory(categoryId, limit, offset);
    return { success: true, data: products };
  }

  async updateSortOrder(updates: Array<{ id: string; sortOrder: number }>): Promise<ServiceResult> {
    const success = await this.categoryRepository.updateSortOrder(updates);
    if (!success) {
      return { success: false, error: 'Failed to update sort order' };
    }
    return { success: true };
  }

  private generateSlug(name: string): string {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }
}
