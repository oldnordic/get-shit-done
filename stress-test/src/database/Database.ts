import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import config from '../config/config';

class DatabaseConnection {
  private db: Database.Database | null = null;
  private static instance: DatabaseConnection;

  private constructor() {}

  static getInstance(): DatabaseConnection {
    if (!DatabaseConnection.instance) {
      DatabaseConnection.instance = new DatabaseConnection();
    }
    return DatabaseConnection.instance;
  }

  connect(): Database.Database {
    if (this.db) {
      return this.db;
    }

    const dbDir = path.dirname(config.database.path);
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }

    this.db = new Database(config.database.path);

    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.db.pragma('synchronous = NORMAL');

    this.db.exec('PRAGMA busy_timeout = 5000');

    return this.db;
  }

  disconnect(): void {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }

  getDatabase(): Database.Database {
    if (!this.db) {
      return this.connect();
    }
    return this.db;
  }

  transaction<T>(fn: () => T): T {
    const db = this.getDatabase();
    const tx = db.transaction(fn);
    return tx();
  }

  run(sql: string, params: any[] = []): Database.RunResult {
    const db = this.getDatabase();
    return db.prepare(sql).run(...params);
  }

  get<T>(sql: string, params: any[] = []): T | undefined {
    const db = this.getDatabase();
    return db.prepare(sql).get(...params) as T | undefined;
  }

  all<T>(sql: string, params: any[] = []): T[] {
    const db = this.getDatabase();
    return db.prepare(sql).all(...params) as T[];
  }

  exec(sql: string): void {
    const db = this.getDatabase();
    db.exec(sql);
  }
}

export default DatabaseConnection;
