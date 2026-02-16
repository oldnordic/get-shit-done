import DatabaseConnection from '../../database/Database';
import { Category, CreateCategoryDto, UpdateCategoryDto, CategoryTree } from './Category';

export class CategoryRepository {
  private db = DatabaseConnection.getInstance();

  async findAll(includeInactive: boolean = false): Promise<Category[]> {
    const sql = includeInactive
      ? 'SELECT * FROM categories ORDER BY sortOrder ASC, name ASC'
      : 'SELECT * FROM categories WHERE active = 1 ORDER BY sortOrder ASC, name ASC';
    const rows = this.db.all<any>(sql);
    return rows.map(this.mapRowToCategory);
  }

  async findById(id: string): Promise<Category | null> {
    const sql = 'SELECT * FROM categories WHERE id = ?';
    const row = this.db.get<any>(sql, [id]);
    return row ? this.mapRowToCategory(row) : null;
  }

  async findBySlug(slug: string): Promise<Category | null> {
    const sql = 'SELECT * FROM categories WHERE slug = ?';
    const row = this.db.get<any>(sql, [slug]);
    return row ? this.mapRowToCategory(row) : null;
  }

  async findByParentId(parentId: string | null): Promise<Category[]> {
    const sql = parentId
      ? 'SELECT * FROM categories WHERE parentId = ? ORDER BY sortOrder ASC'
      : 'SELECT * FROM categories WHERE parentId IS NULL ORDER BY sortOrder ASC';
    const rows = this.db.all<any>(sql, parentId ? [parentId] : []);
    return rows.map(this.mapRowToCategory);
  }

  async findRootCategories(): Promise<Category[]> {
    const sql = 'SELECT * FROM categories WHERE parentId IS NULL AND active = 1 ORDER BY sortOrder ASC';
    const rows = this.db.all<any>(sql);
    return rows.map(this.mapRowToCategory);
  }

  async create(dto: CreateCategoryDto): Promise<Category> {
    const sql = `
      INSERT INTO categories (
        id, name, slug, parentId, description, image, icon,
        sortOrder, active, metadata, createdAt, updatedAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    const now = new Date();
    const id = this.generateId();
    const slug = dto.slug || this.generateSlug(dto.name);

    this.db.run(sql, [
      id,
      dto.name,
      slug,
      dto.parentId || null,
      dto.description || '',
      dto.image || null,
      dto.icon || null,
      dto.sortOrder || 0,
      dto.active !== undefined ? (dto.active ? 1 : 0) : 1,
      JSON.stringify(dto.metadata || {}),
      now.toISOString(),
      now.toISOString(),
    ]);

    return (await this.findById(id))!;
  }

  async update(id: string, dto: UpdateCategoryDto): Promise<Category | null> {
    const updates: string[] = [];
    const params: any[] = [];

    Object.entries(dto).forEach(([key, value]) => {
      if (value !== undefined) {
        if (key === 'metadata') {
          updates.push(`${key} = ?`);
          params.push(JSON.stringify(value));
        } else if (key === 'active') {
          updates.push(`${key} = ?`);
          params.push(value ? 1 : 0);
        } else {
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

    const sql = `UPDATE categories SET ${updates.join(', ')} WHERE id = ?`;
    this.db.run(sql, params);

    return this.findById(id);
  }

  async delete(id: string): Promise<boolean> {
    const hasChildren = await this.hasChildCategories(id);
    if (hasChildren) {
      throw new Error('Cannot delete category with child categories');
    }

    const hasProducts = await this.hasProducts(id);
    if (hasProducts) {
      throw new Error('Cannot delete category with products');
    }

    const sql = 'DELETE FROM categories WHERE id = ?';
    const result = this.db.run(sql, [id]);
    return result.changes > 0;
  }

  async buildTree(): Promise<CategoryTree[]> {
    const allCategories = await this.findAll(true);
    const categoryMap = new Map<string, CategoryTree>();
    const rootCategories: CategoryTree[] = [];

    for (const category of allCategories) {
      categoryMap.set(category.id, {
        ...category,
        children: [],
        productCount: 0,
      });
    }

    for (const category of allCategories) {
      const node = categoryMap.get(category.id)!;

      if (category.parentId) {
        const parent = categoryMap.get(category.parentId);
        if (parent) {
          parent.children.push(node);
        }
      } else {
        rootCategories.push(node);
      }
    }

    for (const [id, node] of categoryMap) {
      node.productCount = await this.getProductCount(id);
    }

    return rootCategories;
  }

  async getPath(categoryId: string): Promise<Category[]> {
    const path: Category[] = [];
    let current = await this.findById(categoryId);

    while (current) {
      path.unshift(current);
      if (current.parentId) {
        current = await this.findById(current.parentId);
      } else {
        current = null;
      }
    }

    return path;
  }

  async getChildren(categoryId: string): Promise<Category[]> {
    return this.findByParentId(categoryId);
  }

  async getDescendants(categoryId: string): Promise<Category[]> {
    const descendants: Category[] = [];
    const children = await this.getChildren(categoryId);

    for (const child of children) {
      descendants.push(child);
      const childDescendants = await this.getDescendants(child.id);
      descendants.push(...childDescendants);
    }

    return descendants;
  }

  async moveCategory(categoryId: string, newParentId: string | null): Promise<boolean> {
    const wouldCreateCycle = await this.wouldCreateCycle(categoryId, newParentId);
    if (wouldCreateCycle) {
      throw new Error('Cannot move category: would create a cycle');
    }

    const sql = 'UPDATE categories SET parentId = ?, updatedAt = ? WHERE id = ?';
    const result = this.db.run(sql, [newParentId, new Date().toISOString(), categoryId]);
    return result.changes > 0;
  }

  async updateSortOrder(updates: Array<{ id: string; sortOrder: number }>): Promise<boolean> {
    const db = this.db.getDatabase();
    const transaction = db.transaction(() => {
      for (const update of updates) {
        const sql = 'UPDATE categories SET sortOrder = ?, updatedAt = ? WHERE id = ?';
        this.db.run(sql, [update.sortOrder, new Date().toISOString(), update.id]);
      }
    });

    try {
      transaction();
      return true;
    } catch {
      return false;
    }
  }

  private async hasChildCategories(categoryId: string): Promise<boolean> {
    const sql = 'SELECT 1 FROM categories WHERE parentId = ? LIMIT 1';
    const result = this.db.get(sql, [categoryId]);
    return result !== undefined;
  }

  private async hasProducts(categoryId: string): Promise<boolean> {
    const sql = 'SELECT 1 FROM products WHERE categoryId = ? LIMIT 1';
    const result = this.db.get(sql, [categoryId]);
    return result !== undefined;
  }

  private async wouldCreateCycle(categoryId: string, newParentId: string | null): Promise<boolean> {
    if (!newParentId) return false;

    let current = await this.findById(newParentId);
    while (current) {
      if (current.id === categoryId) return true;
      if (current.parentId) {
        current = await this.findById(current.parentId);
      } else {
        current = null;
      }
    }
    return false;
  }

  private async getProductCount(categoryId: string): Promise<number> {
    const sql = 'SELECT COUNT(*) as count FROM products WHERE categoryId = ? AND active = 1';
    const result = this.db.get<{ count: number }>(sql, [categoryId]);
    return result?.count || 0;
  }

  private mapRowToCategory(row: any): Category {
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      parentId: row.parentId,
      description: row.description,
      image: row.image,
      icon: row.icon,
      sortOrder: row.sortOrder,
      active: Boolean(row.active),
      metadata: JSON.parse(row.metadata || '{}'),
      createdAt: new Date(row.createdAt),
      updatedAt: new Date(row.updatedAt),
    };
  }

  private generateId(): string {
    return `cat_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
  }

  private generateSlug(name: string): string {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  async existsBySlug(slug: string, excludeId?: string): Promise<boolean> {
    let sql = 'SELECT 1 FROM categories WHERE slug = ?';
    const params: any[] = [slug];

    if (excludeId) {
      sql += ' AND id != ?';
      params.push(excludeId);
    }

    sql += ' LIMIT 1';
    const result = this.db.get(sql, params);
    return result !== undefined;
  }
}
