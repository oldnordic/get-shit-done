import DatabaseConnection from '../Database';

export async function up(): Promise<void> {
  const db = DatabaseConnection.getInstance();

  const sql = `
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      passwordHash TEXT NOT NULL,
      name TEXT NOT NULL,
      avatar TEXT,
      role TEXT NOT NULL DEFAULT 'user',
      isActive INTEGER NOT NULL DEFAULT 1,
      emailVerified INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
    CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
    CREATE INDEX IF NOT EXISTS idx_users_isActive ON users(isActive);
  `;

  db.exec(sql);
}

export async function down(): Promise<void> {
  const db = DatabaseConnection.getInstance();

  const sql = `
    DROP INDEX IF EXISTS idx_users_isActive;
    DROP INDEX IF EXISTS idx_users_role;
    DROP INDEX IF EXISTS idx_users_email;
    DROP TABLE IF EXISTS users;
  `;

  db.exec(sql);
}

export async function run(): Promise<void> {
  try {
    await up();
    console.log('Migration 001_create_users completed successfully');
  } catch (error) {
    console.error('Migration 001_create_users failed:', error);
    throw error;
  }
}

if (require.main === module) {
  run().catch(console.error);
}
