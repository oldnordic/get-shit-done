import DatabaseConnection from '../../database/Database';
import { Inventory, StockReservation, StockTransaction, TransactionType } from './Inventory';

export class InventoryRepository {
  private db = DatabaseConnection.getInstance();

  async findByProductId(productId: string): Promise<Inventory | null> {
    const sql = 'SELECT * FROM inventory WHERE productId = ?';
    const row = this.db.get<any>(sql, [productId]);
    return row ? this.mapRowToInventory(row) : null;
  }

  async findById(id: string): Promise<Inventory | null> {
    const sql = 'SELECT * FROM inventory WHERE id = ?';
    const row = this.db.get<any>(sql, [id]);
    return row ? this.mapRowToInventory(row) : null;
  }

  async findAll(limit: number = 100, offset: number = 0): Promise<Inventory[]> {
    const sql = 'SELECT * FROM inventory ORDER BY updatedAt DESC LIMIT ? OFFSET ?';
    const rows = this.db.all<any>(sql, [limit, offset]);
    return rows.map(this.mapRowToInventory);
  }

  async create(inventory: Omit<Inventory, 'id' | 'createdAt' | 'updatedAt'>): Promise<Inventory> {
    const sql = `
      INSERT INTO inventory (
        id, productId, quantity, reserved, available, reorderLevel,
        reorderQuantity, location, warehouseId, lastRestockedAt, createdAt, updatedAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    const now = new Date();
    const id = this.generateId();

    this.db.run(sql, [
      id,
      inventory.productId,
      inventory.quantity,
      inventory.reserved,
      inventory.available,
      inventory.reorderLevel,
      inventory.reorderQuantity,
      inventory.location,
      inventory.warehouseId,
      inventory.lastRestockedAt?.toISOString() || null,
      now.toISOString(),
      now.toISOString(),
    ]);

    return (await this.findById(id))!;
  }

  async update(id: string, data: Partial<Inventory>): Promise<Inventory | null> {
    const updates: string[] = [];
    const params: any[] = [];

    Object.entries(data).forEach(([key, value]) => {
      if (value !== undefined && key !== 'id' && key !== 'createdAt') {
        updates.push(`${key} = ?`);
        params.push(
          key === 'lastRestockedAt' && value instanceof Date ? value.toISOString() : value
        );
      }
    });

    if (updates.length === 0) {
      return this.findById(id);
    }

    updates.push('updatedAt = ?');
    params.push(new Date().toISOString());
    params.push(id);

    const sql = `UPDATE inventory SET ${updates.join(', ')} WHERE id = ?`;
    this.db.run(sql, params);

    return this.findById(id);
  }

  async updateQuantity(id: string, quantity: number): Promise<boolean> {
    const sql = `
      UPDATE inventory
      SET quantity = ?, available = quantity - reserved, updatedAt = ?
      WHERE id = ?
    `;
    const result = this.db.run(sql, [quantity, new Date().toISOString(), id]);
    return result.changes > 0;
  }

  async adjustQuantity(id: string, adjustment: number): Promise<boolean> {
    const sql = `
      UPDATE inventory
      SET quantity = quantity + ?, available = quantity + ? - reserved, updatedAt = ?
      WHERE id = ?
    `;
    const result = this.db.run(sql, [adjustment, adjustment, new Date().toISOString(), id]);
    return result.changes > 0;
  }

  async reserveStock(productId: string, quantity: number): Promise<boolean> {
    const sql = `
      UPDATE inventory
      SET reserved = reserved + ?, available = quantity - reserved - ?, updatedAt = ?
      WHERE productId = ? AND available >= ?
    `;
    const result = this.db.run(sql, [quantity, quantity, new Date().toISOString(), productId, quantity]);
    return result.changes > 0;
  }

  async releaseReservedStock(productId: string, quantity: number): Promise<boolean> {
    const sql = `
      UPDATE inventory
      SET reserved = reserved - ?, available = quantity - reserved + ?, updatedAt = ?
      WHERE productId = ?
    `;
    const result = this.db.run(sql, [quantity, quantity, new Date().toISOString(), productId]);
    return result.changes > 0;
  }

  async getLowStockProducts(threshold?: number): Promise<Inventory[]> {
    const sql = threshold
      ? 'SELECT * FROM inventory WHERE available <= ? ORDER BY available ASC'
      : 'SELECT * FROM inventory WHERE available <= reorderLevel ORDER BY available ASC';
    const rows = this.db.all<any>(sql, threshold ? [threshold] : []);
    return rows.map(this.mapRowToInventory);
  }

  async getOutOfStockProducts(): Promise<Inventory[]> {
    const sql = 'SELECT * FROM inventory WHERE available = 0 ORDER BY updatedAt DESC';
    const rows = this.db.all<any>(sql);
    return rows.map(this.mapRowToInventory);
  }

  async createReservation(reservation: Omit<StockReservation, 'id' | 'createdAt'>): Promise<StockReservation> {
    const sql = `
      INSERT INTO stock_reservations (id, productId, orderId, quantity, expiresAt, createdAt)
      VALUES (?, ?, ?, ?, ?, ?)
    `;
    const id = this.generateReservationId();
    const now = new Date();

    this.db.run(sql, [
      id,
      reservation.productId,
      reservation.orderId,
      reservation.quantity,
      reservation.expiresAt.toISOString(),
      now.toISOString(),
    ]);

    return {
      id,
      ...reservation,
      createdAt: now,
    };
  }

  async getReservationByOrderId(orderId: string): Promise<StockReservation[]> {
    const sql = 'SELECT * FROM stock_reservations WHERE orderId = ?';
    const rows = this.db.all<any>(sql, [orderId]);
    return rows.map(this.mapRowToReservation);
  }

  async getExpiredReservations(): Promise<StockReservation[]> {
    const sql = 'SELECT * FROM stock_reservations WHERE expiresAt < ?';
    const rows = this.db.all<any>(sql, [new Date().toISOString()]);
    return rows.map(this.mapRowToReservation);
  }

  async deleteReservation(id: string): Promise<boolean> {
    const sql = 'DELETE FROM stock_reservations WHERE id = ?';
    const result = this.db.run(sql, [id]);
    return result.changes > 0;
  }

  async logTransaction(transaction: Omit<StockTransaction, 'id' | 'createdAt'>): Promise<StockTransaction> {
    const sql = `
      INSERT INTO stock_transactions (id, productId, type, quantity, reference, referenceType, notes, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `;
    const id = this.generateTransactionId();
    const now = new Date();

    this.db.run(sql, [
      id,
      transaction.productId,
      transaction.type,
      transaction.quantity,
      transaction.reference,
      transaction.referenceType,
      transaction.notes,
      now.toISOString(),
    ]);

    return {
      id,
      ...transaction,
      createdAt: now,
    };
  }

  async getTransactions(productId?: string, limit: number = 100): Promise<StockTransaction[]> {
    let sql = 'SELECT * FROM stock_transactions';
    const params: any[] = [];

    if (productId) {
      sql += ' WHERE productId = ?';
      params.push(productId);
    }

    sql += ' ORDER BY createdAt DESC LIMIT ?';
    params.push(limit);

    const rows = this.db.all<any>(sql, params);
    return rows.map(this.mapRowToTransaction);
  }

  async delete(id: string): Promise<boolean> {
    const sql = 'DELETE FROM inventory WHERE id = ?';
    const result = this.db.run(sql, [id]);
    return result.changes > 0;
  }

  private mapRowToInventory(row: any): Inventory {
    return {
      id: row.id,
      productId: row.productId,
      quantity: row.quantity,
      reserved: row.reserved,
      available: row.available,
      reorderLevel: row.reorderLevel,
      reorderQuantity: row.reorderQuantity,
      location: row.location,
      warehouseId: row.warehouseId,
      lastRestockedAt: row.lastRestockedAt ? new Date(row.lastRestockedAt) : null,
      createdAt: new Date(row.createdAt),
      updatedAt: new Date(row.updatedAt),
    };
  }

  private mapRowToReservation(row: any): StockReservation {
    return {
      id: row.id,
      productId: row.productId,
      orderId: row.orderId,
      quantity: row.quantity,
      expiresAt: new Date(row.expiresAt),
      createdAt: new Date(row.createdAt),
    };
  }

  private mapRowToTransaction(row: any): StockTransaction {
    return {
      id: row.id,
      productId: row.productId,
      type: row.type,
      quantity: row.quantity,
      reference: row.reference,
      referenceType: row.referenceType,
      notes: row.notes,
      createdAt: new Date(row.createdAt),
    };
  }

  private generateId(): string {
    return `inv_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
  }

  private generateReservationId(): string {
    return `res_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
  }

  private generateTransactionId(): string {
    return `txn_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
  }
}
