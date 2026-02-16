import DatabaseConnection from '../../database/Database';
import { User, CreateUserDto, UpdateUserDto } from './User';

export class UserRepository {
  private db = DatabaseConnection.getInstance();

  async findAll(limit: number = 100, offset: number = 0): Promise<User[]> {
    const sql = `
      SELECT * FROM users
      ORDER BY createdAt DESC
      LIMIT ? OFFSET ?
    `;
    return this.db.all<User>(sql, [limit, offset]);
  }

  async findById(id: string): Promise<User | null> {
    const sql = 'SELECT * FROM users WHERE id = ?';
    const user = this.db.get<User>(sql, [id]);
    return user || null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const sql = 'SELECT * FROM users WHERE email = ?';
    const user = this.db.get<User>(sql, [email]);
    return user || null;
  }

  async create(dto: CreateUserDto): Promise<User> {
    const sql = `
      INSERT INTO users (id, email, passwordHash, name, role, isActive, emailVerified, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    const now = new Date();
    const id = this.generateId();
    const params = [
      id,
      dto.email.toLowerCase(),
      dto.password,
      dto.name,
      dto.role || 'user',
      1,
      0,
      now.toISOString(),
      now.toISOString(),
    ];

    this.db.run(sql, params);

    return (await this.findById(id))!;
  }

  async update(id: string, dto: UpdateUserDto): Promise<User | null> {
    const updates: string[] = [];
    const params: any[] = [];

    if (dto.name !== undefined) {
      updates.push('name = ?');
      params.push(dto.name);
    }
    if (dto.avatar !== undefined) {
      updates.push('avatar = ?');
      params.push(dto.avatar);
    }
    if (dto.role !== undefined) {
      updates.push('role = ?');
      params.push(dto.role);
    }
    if (dto.isActive !== undefined) {
      updates.push('isActive = ?');
      params.push(dto.isActive ? 1 : 0);
    }

    if (updates.length === 0) {
      return this.findById(id);
    }

    updates.push('updatedAt = ?');
    params.push(new Date().toISOString());
    params.push(id);

    const sql = `UPDATE users SET ${updates.join(', ')} WHERE id = ?`;
    this.db.run(sql, params);

    return this.findById(id);
  }

  async updatePassword(id: string, passwordHash: string): Promise<boolean> {
    const sql = `
      UPDATE users
      SET passwordHash = ?, updatedAt = ?
      WHERE id = ?
    `;
    const result = this.db.run(sql, [passwordHash, new Date().toISOString(), id]);
    return result.changes > 0;
  }

  async updateEmailVerification(id: string, verified: boolean): Promise<boolean> {
    const sql = `
      UPDATE users
      SET emailVerified = ?, updatedAt = ?
      WHERE id = ?
    `;
    const result = this.db.run(sql, [verified ? 1 : 0, new Date().toISOString(), id]);
    return result.changes > 0;
  }

  async delete(id: string): Promise<boolean> {
    const sql = 'DELETE FROM users WHERE id = ?';
    const result = this.db.run(sql, [id]);
    return result.changes > 0;
  }

  async count(): Promise<number> {
    const sql = 'SELECT COUNT(*) as count FROM users';
    const result = this.db.get<{ count: number }>(sql);
    return result?.count || 0;
  }

  async findByRole(role: string, limit: number = 100, offset: number = 0): Promise<User[]> {
    const sql = `
      SELECT * FROM users
      WHERE role = ?
      ORDER BY createdAt DESC
      LIMIT ? OFFSET ?
    `;
    return this.db.all<User>(sql, [role, limit, offset]);
  }

  async searchByEmailOrName(query: string, limit: number = 20): Promise<User[]> {
    const sql = `
      SELECT * FROM users
      WHERE email LIKE ? OR name LIKE ?
      ORDER BY name ASC
      LIMIT ?
    `;
    const searchTerm = `%${query}%`;
    return this.db.all<User>(sql, [searchTerm, searchTerm, limit]);
  }

  private generateId(): string {
    return `user_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
  }

  async existsByEmail(email: string): Promise<boolean> {
    const sql = 'SELECT 1 FROM users WHERE email = ? LIMIT 1';
    const result = this.db.get(sql, [email]);
    return result !== undefined;
  }

  async softDelete(id: string): Promise<boolean> {
    const sql = `
      UPDATE users
      SET isActive = 0, updatedAt = ?
      WHERE id = ?
    `;
    const result = this.db.run(sql, [new Date().toISOString(), id]);
    return result.changes > 0;
  }
}
