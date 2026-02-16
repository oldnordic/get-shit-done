import { ProductRepository } from './ProductRepository';
import { ProductFilter as ProductFilterDto, ProductSearchResult } from './Product';
import { Product } from './Product';

export interface FilterOptions {
  page?: number;
  pageSize?: number;
  sortBy?: 'name' | 'price' | 'createdAt' | 'stock';
  sortOrder?: 'asc' | 'desc';
}

export class ProductFilter {
  private repository = new ProductRepository();

  async filter(filter: ProductFilterDto, options: FilterOptions = {}): Promise<ProductSearchResult> {
    const page = options.page || 1;
    const pageSize = options.pageSize || 20;
    const offset = (page - 1) * pageSize;

    let products = await this.repository.filter(filter, pageSize * 2, offset);

    products = this.sortProducts(products, options.sortBy, options.sortOrder);

    const total = await this.repository.count(filter);
    const paginatedProducts = products.slice(0, pageSize);

    return {
      products: paginatedProducts,
      total,
      page,
      pageSize,
    };
  }

  async filterByPriceRange(
    minPrice: number,
    maxPrice: number,
    options: FilterOptions = {}
  ): Promise<ProductSearchResult> {
    return this.filter({ minPrice, maxPrice, active: true }, options);
  }

  async filterByCategory(
    categoryId: string,
    options: FilterOptions = {}
  ): Promise<ProductSearchResult> {
    const page = options.page || 1;
    const pageSize = options.pageSize || 20;
    const offset = (page - 1) * pageSize;

    const products = await this.repository.findByCategory(categoryId, pageSize, offset);
    const total = await this.repository.count({ categoryId });

    return {
      products,
      total,
      page,
      pageSize,
    };
  }

  async filterInStock(options: FilterOptions = {}): Promise<ProductSearchResult> {
    return this.filter({ inStock: true, active: true }, options);
  }

  async filterFeatured(options: FilterOptions = {}): Promise<ProductSearchResult> {
    return this.filter({ featured: true, active: true }, options);
  }

  async filterByTags(tags: string[], options: FilterOptions = {}): Promise<ProductSearchResult> {
    return this.filter({ tags, active: true }, options);
  }

  async getFilterAggregates(): Promise<{
    priceRange: { min: number; max: number };
    categories: { id: string; name: string; count: number }[];
    tags: { tag: string; count: number }[];
  }> {
    const db = this.repository['db'].getDatabase();

    const priceRangeSql = `
      SELECT MIN(price) as minPrice, MAX(price) as maxPrice
      FROM products
      WHERE active = 1
    `;
    const priceResult = db.prepare(priceRangeSql).get() as { minPrice: number; maxPrice: number };

    const categorySql = `
      SELECT c.id, c.name, COUNT(p.id) as count
      FROM categories c
      LEFT JOIN products p ON c.id = p.categoryId AND p.active = 1
      WHERE c.active = 1
      GROUP BY c.id
      ORDER BY count DESC
    `;
    const categories = db.prepare(categorySql).all() as Array<{ id: string; name: string; count: number }>;

    const products = await this.repository.findAll(10000, 0);
    const tagCounts = new Map<string, number>();

    for (const product of products) {
      if (!product.active) continue;

      for (const tag of product.tags) {
        tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
      }
    }

    const tags = Array.from(tagCounts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 50);

    return {
      priceRange: {
        min: priceResult.minPrice || 0,
        max: priceResult.maxPrice || 0,
      },
      categories,
      tags,
    };
  }

  private sortProducts(
    products: Product[],
    sortBy?: string,
    sortOrder?: string
  ): Product[] {
    const sorted = [...products];
    const direction = sortOrder === 'desc' ? -1 : 1;

    switch (sortBy) {
      case 'name':
        sorted.sort((a, b) => direction * a.name.localeCompare(b.name));
        break;
      case 'price':
        sorted.sort((a, b) => direction * (a.price - b.price));
        break;
      case 'createdAt':
        sorted.sort((a, b) => direction * (a.createdAt.getTime() - b.createdAt.getTime()));
        break;
      case 'stock':
        sorted.sort((a, b) => direction * (a.available - b.available));
        break;
      default:
        sorted.sort((a, b) => a.name.localeCompare(b.name));
    }

    return sorted;
  }
}
