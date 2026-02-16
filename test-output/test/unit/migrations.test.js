/**
 * Database Migration Tests
 * Tests for migration system
 */

const fs = require('fs');
const path = require('path');

describe('Migration System', () => {
  const migrationsDir = path.join(__dirname, '../../../database/migrations');

  describe('Migration files exist', () => {
    it('should have 001_create_users_table.js', () => {
      const filePath = path.join(migrationsDir, '001_create_users_table.js');
      expect(fs.existsSync(filePath)).toBe(true);
    });

    it('should have 002_create_sessions_table.js', () => {
      const filePath = path.join(migrationsDir, '002_create_sessions_table.js');
      expect(fs.existsSync(filePath)).toBe(true);
    });

    it('should have 003_create_password_resets_table.js', () => {
      const filePath = path.join(migrationsDir, '003_create_password_resets_table.js');
      expect(fs.existsSync(filePath)).toBe(true);
    });

    it('should have 004_add_user_indexes.js', () => {
      const filePath = path.join(migrationsDir, '004_add_user_indexes.js');
      expect(fs.existsSync(filePath)).toBe(true);
    });
  });

  describe('Migration structure', () => {
    it('should export up() and down() functions', () => {
      const migration001 = require(path.join(migrationsDir, '001_create_users_table.js'));

      expect(typeof migration001.up).toBe('function');
      expect(typeof migration001.down).toBe('function');
    });

    it('should have proper naming convention', () => {
      const files = fs.readdirSync(migrationsDir).filter(f => f.endsWith('.js') && f !== 'index.js');

      files.forEach(file => {
        expect(file).toMatch(/^\d{3}_[a-z_]+\.js$/);
      });
    });
  });
});

describe('Schema File', () => {
  const schemaPath = path.join(__dirname, '../../../database/schema.sql');

  it('should exist', () => {
    expect(fs.existsSync(schemaPath)).toBe(true);
  });

  it('should contain users table definition', () => {
    const schema = fs.readFileSync(schemaPath, 'utf8');
    expect(schema).toContain('CREATE TABLE IF NOT EXISTS users');
  });

  it('should contain sessions table definition', () => {
    const schema = fs.readFileSync(schemaPath, 'utf8');
    expect(schema).toContain('CREATE TABLE IF NOT EXISTS sessions');
  });

  it('should contain password_resets table definition', () => {
    const schema = fs.readFileSync(schemaPath, 'utf8');
    expect(schema).toContain('CREATE TABLE IF NOT EXISTS password_resets');
  });

  it('should have foreign key constraints', () => {
    const schema = fs.readFileSync(schemaPath, 'utf8');
    expect(schema).toContain('FOREIGN KEY');
  });

  it('should have indexes', () => {
    const schema = fs.readFileSync(schemaPath, 'utf8');
    expect(schema).toContain('CREATE INDEX');
  });
});
