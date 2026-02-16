import DatabaseConnection from '../../database/Database';
import { Review, ReviewStatus } from './Review';

export class ReviewRepository {
  private db = DatabaseConnection.getInstance();

  async create(review: Omit<Review, 'id' | 'createdAt' | 'updatedAt'>): Promise<Review> {
    const sql = `
      INSERT INTO reviews (
        id, productId, userId, orderId, rating, title, comment, pros, cons,
        images, status, verifiedPurchase, helpful, notHelpful, adminResponse,
        createdAt, updatedAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    const now = new Date();
    const id = this.generateId();

    this.db.run(sql, [
      id,
      review.productId,
      review.userId,
      review.orderId || null,
      review.rating,
      review.title,
      review.comment,
      JSON.stringify(review.pros),
      JSON.stringify(review.cons),
      JSON.stringify(review.images),
      review.status,
      review.verifiedPurchase ? 1 : 0,
      review.helpful,
      review.notHelpful,
      review.adminResponse || null,
      now.toISOString(),
      now.toISOString(),
    ]);

    return (await this.findById(id))!;
  }

  async findById(id: string): Promise<Review | null> {
    const sql = 'SELECT * FROM reviews WHERE id = ?';
    const row = this.db.get<any>(sql, [id]);
    return row ? this.mapRowToReview(row) : null;
  }

  async findByProductId(productId: string, limit: number = 50, offset: number = 0): Promise<Review[]> {
    const sql = `
      SELECT * FROM reviews
      WHERE productId = ? AND status = ?
      ORDER BY helpful DESC, createdAt DESC
      LIMIT ? OFFSET ?
    `;
    const rows = this.db.all<any>(sql, [productId, ReviewStatus.APPROVED, limit, offset]);
    return rows.map(this.mapRowToReview);
  }

  async findByUserId(userId: string, limit: number = 50, offset: number = 0): Promise<Review[]> {
    const sql = `
      SELECT * FROM reviews
      WHERE userId = ?
      ORDER BY createdAt DESC
      LIMIT ? OFFSET ?
    `;
    const rows = this.db.get<any>(sql, [userId, limit, offset]);
    return rows.map(this.mapRowToReview);
  }

  async findByStatus(status: ReviewStatus, limit: number = 100, offset: number = 0): Promise<Review[]> {
    const sql = `
      SELECT * FROM reviews
      WHERE status = ?
      ORDER BY createdAt DESC
      LIMIT ? OFFSET ?
    `;
    const rows = this.db.all<any>(sql, [status, limit, offset]);
    return rows.map(this.mapRowToReview);
  }

  async update(id: string, data: Partial<Review>): Promise<Review | null> {
    const updates: string[] = [];
    const params: any[] = [];

    Object.entries(data).forEach(([key, value]) => {
      if (value !== undefined && key !== 'id' && key !== 'createdAt') {
        if (key === 'pros' || key === 'cons' || key === 'images') {
          updates.push(`${key} = ?`);
          params.push(JSON.stringify(value));
        } else if (key === 'verifiedPurchase') {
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

    const sql = `UPDATE reviews SET ${updates.join(', ')} WHERE id = ?`;
    this.db.run(sql, params);

    return this.findById(id);
  }

  async updateStatus(id: string, status: ReviewStatus): Promise<boolean> {
    const sql = 'UPDATE reviews SET status = ?, updatedAt = ? WHERE id = ?';
    const result = this.db.run(sql, [status, new Date().toISOString(), id]);
    return result.changes > 0;
  }

  async incrementHelpful(id: string): Promise<boolean> {
    const sql = 'UPDATE reviews SET helpful = helpful + 1, updatedAt = ? WHERE id = ?';
    const result = this.db.run(sql, [new Date().toISOString(), id]);
    return result.changes > 0;
  }

  async incrementNotHelpful(id: string): Promise<boolean> {
    const sql = 'UPDATE reviews SET notHelpful = notHelpful + 1, updatedAt = ? WHERE id = ?';
    const result = this.db.run(sql, [new Date().toISOString(), id]);
    return result.changes > 0;
  }

  async delete(id: string): Promise<boolean> {
    const sql = 'DELETE FROM reviews WHERE id = ?';
    const result = this.db.run(sql, [id]);
    return result.changes > 0;
  }

  async getProductStats(productId: string): Promise<{
    averageRating: number;
    totalReviews: number;
    ratingDistribution: Record<string, number>;
  }> {
    const sql = `
      SELECT
        AVG(rating) as averageRating,
        COUNT(*) as totalReviews
      FROM reviews
      WHERE productId = ? AND status = ?
    `;
    const result = this.db.get<any>(sql, [productId, ReviewStatus.APPROVED]);

    const distributionSql = `
      SELECT rating, COUNT(*) as count
      FROM reviews
      WHERE productId = ? AND status = ?
      GROUP BY rating
    `;
    const distributionRows = this.db.all<any>(distributionSql, [productId, ReviewStatus.APPROVED]);

    const ratingDistribution: Record<string, number> = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
    for (const row of distributionRows) {
      ratingDistribution[row.rating.toString()] = row.count;
    }

    return {
      averageRating: result.averageRating || 0,
      totalReviews: result.totalReviews || 0,
      ratingDistribution,
    };
  }

  async getUserReviewForProduct(userId: string, productId: string): Promise<Review | null> {
    const sql = 'SELECT * FROM reviews WHERE userId = ? AND productId = ?';
    const row = this.db.get<any>(sql, [userId, productId]);
    return row ? this.mapRowToReview(row) : null;
  }

  async countByStatus(status: ReviewStatus): Promise<number> {
    const sql = 'SELECT COUNT(*) as count FROM reviews WHERE status = ?';
    const result = this.db.get<{ count: number }>(sql, [status]);
    return result?.count || 0;
  }

  private mapRowToReview(row: any): Review {
    return {
      id: row.id,
      productId: row.productId,
      userId: row.userId,
      orderId: row.orderId,
      rating: row.rating,
      title: row.title,
      comment: row.comment,
      pros: JSON.parse(row.pros || '[]'),
      cons: JSON.parse(row.cons || '[]'),
      images: JSON.parse(row.images || '[]'),
      status: row.status,
      verifiedPurchase: Boolean(row.verifiedPurchase),
      helpful: row.helpful,
      notHelpful: row.notHelpful,
      adminResponse: row.adminResponse,
      createdAt: new Date(row.createdAt),
      updatedAt: new Date(row.updatedAt),
    };
  }

  private generateId(): string {
    return `rev_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
  }
}
