import DatabaseConnection from '../../database/Database';
import { Product, CreateProductDto, UpdateProductDto, ProductFilter } from './Product';

export class ProductRepository {
  private db = DatabaseConnection.getInstance();

  async findAll(limit: number = 100, offset: number = 0): Promise<Product[]> {
    const sql = `
      SELECT * FROM products
      ORDER BY createdAt DESC
      LIMIT ? OFFSET ?
    `;
    const rows = this.db.all<any>(sql, [limit, offset]);
    return rows.map(this.mapRowToProduct);
  }

  async findById(id: string): Promise<Product | null> {
    const sql = 'SELECT * FROM products WHERE id = ?';
    const row = this.db.get<any>(sql, [id]);
    return row ? this.mapRowToProduct(row) : null;
  }

  async findBySku(sku: string): Promise<Product | null> {
    const sql = 'SELECT * FROM products WHERE sku = ?';
    const row = this.db.get<any>(sql, [sku]);
    return row ? this.mapRowToProduct(row) : null;
  }

  async findByCategory(categoryId: string, limit: number = 100, offset: number = 0): Promise<Product[]> {
    const sql = `
      SELECT * FROM products
      WHERE categoryId = ?
      ORDER BY name ASC
      LIMIT ? OFFSET ?
    `;
    const rows = this.db.all<any>(sql, [categoryId, limit, offset]);
    return rows.map(this.mapRowToProduct);
  }

  async create(dto: CreateProductDto): Promise<Product> {
    const sql = `
      INSERT INTO products (
        id, name, description, price, sku, categoryId, images,
        stock, reserved, available, active, featured, attributes,
        tags, weight, dimensions, createdAt, updatedAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    const now = new Date();
    const id = this.generateId();
    const stock = dto.stock || 0;
    const reserved = 0;
    const available = stock - reserved;

    this.db.run(sql, [
      id,
      dto.name,
      dto.description || '',
      dto.price,
      dto.sku,
      dto.categoryId,
      JSON.stringify(dto.images || []),
      stock,
      reserved,
      available,
      dto.active !== undefined ? (dto.active ? 1 : 0) : 1,
      dto.featured !== undefined ? (dto.featured ? 1 : 0) : 0,
      JSON.stringify(dto.attributes || {}),
      JSON.stringify(dto.tags || []),
      dto.weight || 0,
      JSON.stringify(dto.dimensions || { length: 0, width: 0, height: 0 }),
      now.toISOString(),
      now.toISOString(),
    ]);

    return (await this.findById(id))!;
  }

  async update(id: string, dto: UpdateProductDto): Promise<Product | null> {
    const updates: string[] = [];
    const params: any[] = [];

    Object.entries(dto).forEach(([key, value]) => {
      if (value !== undefined) {
        switch (key) {
          case 'images':
          case 'attributes':
          case 'tags':
          case 'dimensions':
            updates.push(`${key} = ?`);
            params.push(JSON.stringify(value));
            break;
          case 'active':
          case 'featured':
            updates.push(`${key} = ?`);
            params.push(value ? 1 : 0);
            break;
          default:
            updates.push(`${key} = ?`);
            params.push(value);
        }
      }
    });

    if (updates.length === 0) {
      return this.findById(id);
    }

    updates.push('updatedAt = ?');
    params.push(new Date().toISOString());
    params.push(id);

    const sql = `UPDATE products SET ${updates.join(', ')} WHERE id = ?`;
    this.db.run(sql, params);

    return this.findById(id);
  }

  async delete(id: string): Promise<boolean> {
    const sql = 'DELETE FROM products WHERE id = ?';
    const result = this.db.run(sql, [id]);
    return result.changes > 0;
  }

  async filter(filter: ProductFilter, limit: number = 50, offset: number = 0): Promise<Product[]> {
    const conditions: string[] = [];
    const params: any[] = [];

    if (filter.categoryId) {
      conditions.push('categoryId = ?');
      params.push(filter.categoryId);
    }

    if (filter.minPrice !== undefined) {
      conditions.push('price >= ?');
      params.push(filter.minPrice);
    }

    if (filter.maxPrice !== undefined) {
      conditions.push('price <= ?');
      params.push(filter.maxPrice);
    }

    if (filter.inStock) {
      conditions.push('available > 0');
    }

    if (filter.active !== undefined) {
      conditions.push('active = ?');
      params.push(filter.active ? 1 : 0);
    }

    if (filter.featured) {
      conditions.push('featured = ?');
      params.push(1);
    }

    if (filter.tags && filter.tags.length > 0) {
      conditions.push("tags LIKE ?");
      for (const tag of filter.tags) {
        params.push(`%${tag}%`);
      }
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sql = `SELECT * FROM products ${whereClause} ORDER BY name ASC LIMIT ? OFFSET ?`;

    params.push(limit, offset);
    const rows = this.db.all<any>(sql, params);
    return rows.map(this.mapRowToProduct);
  }

  async search(query: string, limit: number = 50): Promise<Product[]> {
    const searchTerm = `%${query}%`;
    const sql = `
      SELECT * FROM products
      WHERE name LIKE ? OR description LIKE ? OR sku LIKE ?
      AND active = 1
      ORDER BY
        CASE
          WHEN name LIKE ? THEN 1
          WHEN sku LIKE ? THEN 2
          ELSE 3
        END,
        name ASC
      LIMIT ?
    `;
    const rows = this.db.all<any>(sql, [searchTerm, searchTerm, searchTerm, searchTerm, searchTerm, limit]);
    return rows.map(this.mapRowToProduct);
  }

  async count(filter?: ProductFilter): Promise<number> {
    let sql = 'SELECT COUNT(*) as count FROM products';
    const params: any[] = [];

    if (filter) {
      const conditions: string[] = [];

      if (filter.categoryId) {
        conditions.push('categoryId = ?');
        params.push(filter.categoryId);
      }

      if (filter.minPrice !== undefined) {
        conditions.push('price >= ?');
        params.push(filter.minPrice);
      }

      if (filter.maxPrice !== undefined) {
        conditions.push('price <= ?');
        params.push(filter.maxPrice);
      }

      if (filter.inStock) {
        conditions.push('available > 0');
      }

      if (filter.active !== undefined) {
        conditions.push('active = ?');
        params.push(filter.active ? 1 : 0);
      }

      if (conditions.length > 0) {
        sql += ` WHERE ${conditions.join(' AND ')}`;
      }
    }

    const result = this.db.get<{ count: number }>(sql, params);
    return result?.count || 0;
  }

  async updateStock(id: string, quantity: number): Promise<boolean> {
    const sql = `
      UPDATE products
      SET stock = stock + ?, available = available + ?, updatedAt = ?
      WHERE id = ?
    `;
    const result = this.db.run(sql, [quantity, quantity, new Date().toISOString(), id]);
    return result.changes > 0;
  }

  async reserveStock(id: string, quantity: number): Promise<boolean> {
    const sql = `
      UPDATE products
      SET reserved = reserved + ?, available = available - ?, updatedAt = ?
      WHERE id = ? AND available >= ?
    `;
    const result = this.db.run(sql, [quantity, quantity, new Date().toISOString(), id, quantity]);
    return result.changes > 0;
  }

  async releaseReservedStock(id: string, quantity: number): Promise<boolean> {
    const sql = `
      UPDATE products
      SET reserved = reserved - ?, available = available + ?, updatedAt = ?
      WHERE id = ?
    `;
    const result = this.db.run(sql, [quantity, quantity, new Date().toISOString(), id]);
    return result.changes > 0;
  }

  async getFeaturedProducts(limit: number = 10): Promise<Product[]> {
    const sql = `
      SELECT * FROM products
      WHERE featured = 1 AND active = 1
      ORDER BY sortOrder ASC, createdAt DESC
      LIMIT ?
    `;
    const rows = this.db.all<any>(sql, [limit]);
    return rows.map(this.mapRowToProduct);
  }

  async getLowStockProducts(threshold: number = 10): Promise<Product[]> {
    const sql = `
      SELECT * FROM products
      WHERE available < ? AND active = 1
      ORDER BY available ASC
    `;
    const rows = this.db.all<any>(sql, [threshold]);
    return rows.map(this.mapRowToProduct);
  }

  private mapRowToProduct(row: any): Product {
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      price: row.price,
      sku: row.sku,
      categoryId: row.categoryId,
      images: JSON.parse(row.images || '[]'),
      stock: row.stock,
      reserved: row.reserved,
      available: row.available,
      active: Boolean(row.active),
      featured: Boolean(row.featured),
      attributes: JSON.parse(row.attributes || '{}'),
      tags: JSON.parse(row.tags || '[]'),
      weight: row.weight,
      dimensions: JSON.parse(row.dimensions || '{"length":0,"width":0,"height":0}'),
      createdAt: new Date(row.createdAt),
      updatedAt: new Date(row.updatedAt),
    };
  }

  private generateId(): string {
    return `prod_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
  }

  async existsBySku(sku: string): Promise<boolean> {
    const sql = 'SELECT 1 FROM products WHERE sku = ? LIMIT 1';
    const result = this.db.get(sql, [sku]);
    return result !== undefined;
  }

  async findWithCategory(categoryId: string, active: boolean = true): Promise<Product[]> {
    const sql = `
      SELECT * FROM products
      WHERE categoryId = ? AND active = ?
      ORDER BY name ASC
    `;
    const rows = this.db.all<any>(sql, [categoryId, active ? 1 : 0]);
    return rows.map(this.mapRowToProduct);
  }

  async batchUpdateStock(updates: Array<{ id: string; quantity: number }>): Promise<boolean> {
    const db = this.db.getDatabase();
    const transaction = db.transaction(() => {
      for (const update of updates) {
        const sql = `
          UPDATE products
          SET stock = stock + ?, available = available + ?, updatedAt = ?
          WHERE id = ?
        `;
        this.db.run(sql, [update.quantity, update.quantity, new Date().toISOString(), update.id]);
      }
    });

    try {
      transaction();
      return true;
    } catch {
      return false;
    }
  }
}
