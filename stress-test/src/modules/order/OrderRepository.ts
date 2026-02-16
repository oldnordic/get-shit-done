import DatabaseConnection from '../../database/Database';
import { Order, OrderStatus } from './Order';

export class OrderRepository {
  private db = DatabaseConnection.getInstance();

  async create(order: Omit<Order, 'id' | 'orderNumber' | 'createdAt' | 'updatedAt'>): Promise<Order> {
    const sql = `
      INSERT INTO orders (
        id, userId, orderNumber, status, subtotal, tax, shipping, discount, total,
        currency, shippingAddress, billingAddress, payment, notes, createdAt, updatedAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    const now = new Date();
    const id = this.generateId();
    const orderNumber = this.generateOrderNumber();

    this.db.run(sql, [
      id,
      order.userId,
      orderNumber,
      order.status,
      order.subtotal,
      order.tax,
      order.shipping,
      order.discount,
      order.total,
      order.currency,
      JSON.stringify(order.shippingAddress),
      JSON.stringify(order.billingAddress),
      JSON.stringify(order.payment),
      order.notes || null,
      now.toISOString(),
      now.toISOString(),
    ]);

    for (const item of order.items) {
      await this.createOrderItem(id, item);
    }

    return (await this.findById(id))!;
  }

  async findById(id: string): Promise<Order | null> {
    const sql = 'SELECT * FROM orders WHERE id = ?';
    const row = this.db.get<any>(sql, [id]);
    return row ? this.mapRowToOrder(row) : null;
  }

  async findByOrderNumber(orderNumber: string): Promise<Order | null> {
    const sql = 'SELECT * FROM orders WHERE orderNumber = ?';
    const row = this.db.get<any>(sql, [orderNumber]);
    return row ? this.mapRowToOrder(row) : null;
  }

  async findByUserId(userId: string, limit: number = 50, offset: number = 0): Promise<Order[]> {
    const sql = `
      SELECT * FROM orders
      WHERE userId = ?
      ORDER BY createdAt DESC
      LIMIT ? OFFSET ?
    `;
    const rows = this.db.all<any>(sql, [userId, limit, offset]);
    return rows.map(this.mapRowToOrder);
  }

  async findByStatus(status: OrderStatus, limit: number = 100, offset: number = 0): Promise<Order[]> {
    const sql = `
      SELECT * FROM orders
      WHERE status = ?
      ORDER BY createdAt DESC
      LIMIT ? OFFSET ?
    `;
    const rows = this.db.all<any>(sql, [status, limit, offset]);
    return rows.map(this.mapRowToOrder);
  }

  async updateStatus(id: string, status: OrderStatus): Promise<boolean> {
    const sql = 'UPDATE orders SET status = ?, updatedAt = ? WHERE id = ?';
    const result = this.db.run(sql, [status, new Date().toISOString(), id]);
    return result.changes > 0;
  }

  async updatePaymentStatus(id: string, paymentStatus: string): Promise<boolean> {
    const order = await this.findById(id);
    if (!order) return false;

    const payment = { ...order.payment, status: paymentStatus };

    const sql = `
      UPDATE orders
      SET payment = ?, updatedAt = ?
      WHERE id = ?
    `;
    const result = this.db.run(sql, [JSON.stringify(payment), new Date().toISOString(), id]);
    return result.changes > 0;
  }

  async update(id: string, data: Partial<Order>): Promise<Order | null> {
    const updates: string[] = [];
    const params: any[] = [];

    Object.entries(data).forEach(([key, value]) => {
      if (value !== undefined && key !== 'id' && key !== 'items' && key !== 'createdAt' && key !== 'orderNumber') {
        if (key === 'shippingAddress' || key === 'billingAddress' || key === 'payment') {
          updates.push(`${key} = ?`);
          params.push(JSON.stringify(value));
        } else if (key === 'updatedAt') {
          updates.push(`${key} = ?`);
          params.push(value);
        } else {
          updates.push(`${key} = ?`);
          params.push(value);
        }
      }
    });

    if (updates.length === 0) {
      return this.findById(id);
    }

    if (!updates.includes('updatedAt = ?')) {
      updates.push('updatedAt = ?');
      params.push(new Date().toISOString());
    }

    params.push(id);

    const sql = `UPDATE orders SET ${updates.join(', ')} WHERE id = ?`;
    this.db.run(sql, params);

    return this.findById(id);
  }

  async delete(id: string): Promise<boolean> {
    const db = this.db.getDatabase();
    const transaction = db.transaction(() => {
      this.db.run('DELETE FROM order_items WHERE orderId = ?', [id]);
      this.db.run('DELETE FROM orders WHERE id = ?', [id]);
    });

    try {
      transaction();
      return true;
    } catch {
      return false;
    }
  }

  async count(): Promise<number> {
    const sql = 'SELECT COUNT(*) as count FROM orders';
    const result = this.db.get<{ count: number }>(sql);
    return result?.count || 0;
  }

  async countByStatus(status: OrderStatus): Promise<number> {
    const sql = 'SELECT COUNT(*) as count FROM orders WHERE status = ?';
    const result = this.db.get<{ count: number }>(sql, [status]);
    return result?.count || 0;
  }

  async countByUserId(userId: string): Promise<number> {
    const sql = 'SELECT COUNT(*) as count FROM orders WHERE userId = ?';
    const result = this.db.get<{ count: number }>(sql, [userId]);
    return result?.count || 0;
  }

  async getRevenue(startDate?: Date, endDate?: Date): Promise<number> {
    let sql = 'SELECT SUM(total) as revenue FROM orders WHERE status NOT IN (?, ?)';
    const params: any[] = [OrderStatus.CANCELLED, OrderStatus.REFUNDED];

    if (startDate) {
      sql += ' AND createdAt >= ?';
      params.push(startDate.toISOString());
    }

    if (endDate) {
      sql += ' AND createdAt <= ?';
      params.push(endDate.toISOString());
    }

    const result = this.db.get<{ revenue: number }>(sql, params);
    return result?.revenue || 0;
  }

  private async createOrderItem(orderId: string, item: any): Promise<void> {
    const sql = `
      INSERT INTO order_items (
        id, orderId, productId, productName, productSku, productImage,
        quantity, unitPrice, totalPrice, addedAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    const id = this.generateItemId();

    this.db.run(sql, [
      id,
      orderId,
      item.productId,
      item.productName,
      item.productSku,
      item.productImage,
      item.quantity,
      item.unitPrice,
      item.totalPrice,
      new Date().toISOString(),
    ]);
  }

  private async getOrderItems(orderId: string): Promise<any[]> {
    const sql = 'SELECT * FROM order_items WHERE orderId = ? ORDER BY addedAt ASC';
    return this.db.all<any>(sql, [orderId]);
  }

  private mapRowToOrder(row: any): Order {
    return {
      id: row.id,
      userId: row.userId,
      orderNumber: row.orderNumber,
      status: row.status,
      items: [],
      subtotal: row.subtotal,
      tax: row.tax,
      shipping: row.shipping,
      discount: row.discount,
      total: row.total,
      currency: row.currency,
      shippingAddress: JSON.parse(row.shippingAddress || '{}'),
      billingAddress: JSON.parse(row.billingAddress || '{}'),
      payment: JSON.parse(row.payment || '{}'),
      notes: row.notes,
      createdAt: new Date(row.createdAt),
      updatedAt: new Date(row.updatedAt),
    };
  }

  private generateId(): string {
    return `order_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
  }

  private generateOrderNumber(): string {
    const timestamp = Date.now().toString(36).toUpperCase();
    const random = Math.random().toString(36).substring(2, 8).toUpperCase();
    return `ORD-${timestamp}-${random}`;
  }

  private generateItemId(): string {
    return `item_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
  }
}
