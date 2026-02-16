import DatabaseConnection from '../../database/Database';
import { Cart, CreateCartDto } from './Cart';

export class CartRepository {
  private db = DatabaseConnection.getInstance();

  async create(dto: CreateCartDto): Promise<Cart> {
    const sql = `
      INSERT INTO carts (
        id, userId, sessionId, subtotal, tax, shipping, total,
        currency, createdAt, updatedAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    const now = new Date();
    const id = this.generateId();

    this.db.run(sql, [
      id,
      dto.userId || null,
      dto.sessionId || null,
      0,
      0,
      0,
      0,
      'USD',
      now.toISOString(),
      now.toISOString(),
    ]);

    return (await this.findById(id))!;
  }

  async findById(id: string): Promise<Cart | null> {
    const sql = 'SELECT * FROM carts WHERE id = ?';
    const row = this.db.get<any>(sql, [id]);
    return row ? this.mapRowToCart(row) : null;
  }

  async findByUserId(userId: string): Promise<Cart | null> {
    const sql = 'SELECT * FROM carts WHERE userId = ? ORDER BY updatedAt DESC LIMIT 1';
    const row = this.db.get<any>(sql, [userId]);
    return row ? this.mapRowToCart(row) : null;
  }

  async findBySessionId(sessionId: string): Promise<Cart | null> {
    const sql = 'SELECT * FROM carts WHERE sessionId = ? ORDER BY updatedAt DESC LIMIT 1';
    const row = this.db.get<any>(sql, [sessionId]);
    return row ? this.mapRowToCart(row) : null;
  }

  async findOrCreateForUser(userId: string): Promise<Cart> {
    let cart = await this.findByUserId(userId);
    if (!cart) {
      cart = await this.create({ userId });
    }
    return cart;
  }

  async findOrCreateForSession(sessionId: string): Promise<Cart> {
    let cart = await this.findBySessionId(sessionId);
    if (!cart) {
      cart = await this.create({ sessionId });
    }
    return cart;
  }

  async updateTotals(id: string, totals: { subtotal: number; tax: number; shipping: number; total: number }): Promise<boolean> {
    const sql = `
      UPDATE carts
      SET subtotal = ?, tax = ?, shipping = ?, total = ?, updatedAt = ?
      WHERE id = ?
    `;
    const result = this.db.run(sql, [
      totals.subtotal,
      totals.tax,
      totals.shipping,
      totals.total,
      new Date().toISOString(),
      id,
    ]);
    return result.changes > 0;
  }

  async update(id: string, data: Partial<Cart>): Promise<boolean> {
    const updates: string[] = [];
    const params: any[] = [];

    Object.entries(data).forEach(([key, value]) => {
      if (value !== undefined && key !== 'id' && key !== 'items' && key !== 'createdAt') {
        updates.push(`${key} = ?`);
        params.push(value);
      }
    });

    if (updates.length === 0) {
      return true;
    }

    updates.push('updatedAt = ?');
    params.push(new Date().toISOString());
    params.push(id);

    const sql = `UPDATE carts SET ${updates.join(', ')} WHERE id = ?`;
    const result = this.db.run(sql, params);
    return result.changes > 0;
  }

  async delete(id: string): Promise<boolean> {
    const sql = 'DELETE FROM carts WHERE id = ?';
    const result = this.db.run(sql, [id]);
    return result.changes > 0;
  }

  async clear(id: string): Promise<boolean> {
    const db = this.db.getDatabase();
    const transaction = db.transaction(() => {
      this.db.run('DELETE FROM cart_items WHERE cartId = ?', [id]);
      this.db.run(
        'UPDATE carts SET subtotal = 0, tax = 0, shipping = 0, total = 0, updatedAt = ? WHERE id = ?',
        [new Date().toISOString(), id]
      );
    });

    try {
      transaction();
      return true;
    } catch {
      return false;
    }
  }

  async mergeGuestCart(guestSessionId: string, userId: string): Promise<Cart | null> {
    const guestCart = await this.findBySessionId(guestSessionId);
    if (!guestCart) {
      return await this.findOrCreateForUser(userId);
    }

    const userCart = await this.findOrCreateForUser(userId);

    const guestItems = await this.getItems(guestCart.id);
    for (const item of guestItems) {
      await this.addItem(userCart.id, {
        productId: item.productId,
        quantity: item.quantity,
      });
    }

    await this.delete(guestCart.id);

    return await this.findById(userCart.id);
  }

  async addItem(cartId: string, item: { productId: string; quantity: number }): Promise<void> {
    const sql = `
      INSERT INTO cart_items (id, cartId, productId, quantity, unitPrice, totalPrice, addedAt)
      VALUES (?, ?, ?, ?, 0, 0, ?)
    `;
    const id = this.generateItemId();

    this.db.run(sql, [id, cartId, item.productId, item.quantity, new Date().toISOString()]);
  }

  async updateItemQuantity(cartId: string, itemId: string, quantity: number): Promise<boolean> {
    const sql = `
      UPDATE cart_items
      SET quantity = ?, updatedAt = ?
      WHERE id = ? AND cartId = ?
    `;
    const result = this.db.run(sql, [quantity, new Date().toISOString(), itemId, cartId]);
    return result.changes > 0;
  }

  async removeItem(cartId: string, itemId: string): Promise<boolean> {
    const sql = 'DELETE FROM cart_items WHERE id = ? AND cartId = ?';
    const result = this.db.run(sql, [itemId, cartId]);
    return result.changes > 0;
  }

  async getItems(cartId: string): Promise<any[]> {
    const sql = `
      SELECT * FROM cart_items
      WHERE cartId = ?
      ORDER BY addedAt DESC
    `;
    return this.db.all<any>(sql, [cartId]);
  }

  async getItem(cartId: string, itemId: string): Promise<any | null> {
    const sql = 'SELECT * FROM cart_items WHERE id = ? AND cartId = ?';
    const row = this.db.get<any>(sql, [itemId, cartId]);
    return row || null;
  }

  async getItemByProductId(cartId: string, productId: string): Promise<any | null> {
    const sql = 'SELECT * FROM cart_items WHERE cartId = ? AND productId = ?';
    const row = this.db.get<any>(sql, [cartId, productId]);
    return row || null;
  }

  private mapRowToCart(row: any): Cart {
    return {
      id: row.id,
      userId: row.userId,
      sessionId: row.sessionId,
      items: [],
      subtotal: row.subtotal,
      tax: row.tax,
      shipping: row.shipping,
      total: row.total,
      currency: row.currency,
      createdAt: new Date(row.createdAt),
      updatedAt: new Date(row.updatedAt),
    };
  }

  private generateId(): string {
    return `cart_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
  }

  private generateItemId(): string {
    return `item_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
  }
}
