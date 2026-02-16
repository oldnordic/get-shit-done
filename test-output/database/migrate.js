#!/usr/bin/env node

/**
 * Database Migration Runner
 * Usage: node migrate.js [up|down|status|create [name]]
 */

const fs = require('fs');
const path = require('path');
const { getConnection, getSchemaVersion, setSchemaVersion, queryOne, queryAll } = require('./connection');

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

/**
 * Get all migration files sorted by name
 * @returns {Array} Sorted migration file objects
 */
function getMigrationFiles() {
  const files = fs.readdirSync(MIGRATIONS_DIR)
    .filter(f => f.endsWith('.js') && f !== 'index.js')
    .sort();

  return files.map(file => {
    const match = file.match(/^(\d+)_(.+)\.js$/);
    if (!match) return null;

    return {
      file,
      version: parseInt(match[1], 10),
      name: match[2],
      path: path.join(MIGRATIONS_DIR, file)
    };
  }).filter(Boolean);
}

/**
 * Get all applied migrations from database
 * @returns {Array} Applied migration versions
 */
function getAppliedMigrations() {
  try {
    const rows = queryAll("SELECT version FROM schema_migrations ORDER BY version");
    return rows.map(r => r.version);
  } catch (err) {
    // Table doesn't exist yet
    return [];
  }
}

/**
 * Run pending migrations
 */
function migrateUp() {
  console.log('Running migrations...\n');

  const migrations = getMigrationFiles();
  const applied = getAppliedMigrations();
  const current = getSchemaVersion();

  console.log(`Current schema version: ${current}`);
  console.log(`Applied migrations: ${applied.join(', ') || 'none'}`);
  console.log(`Available migrations: ${migrations.map(m => m.version).join(', ')}`);
  console.log('');

  const pending = migrations.filter(m => !applied.includes(m.version));

  if (pending.length === 0) {
    console.log('No pending migrations.');
    return;
  }

  console.log(`Running ${pending.length} pending migration(s):\n`);

  for (const migration of pending) {
    const mod = require(migration.path);

    console.log(`[${migration.version}] ${migration.name}...`);

    try {
      mod.up();
      setSchemaVersion(migration.version);
      console.log(`[${migration.version}] SUCCESS\n`);
    } catch (err) {
      console.error(`[${migration.version}] FAILED:`, err.message);
      throw err;
    }
  }

  console.log('Migration complete!');
}

/**
 * Rollback last migration
 * @param {number} count - Number of migrations to rollback
 */
function migrateDown(count = 1) {
  console.log('Rolling back migrations...\n');

  const migrations = getMigrationFiles();
  const applied = getAppliedMigrations();

  // Sort in reverse order for rollback
  const toRollback = applied
    .sort((a, b) => b - a)
    .slice(0, count)
    .map(version => migrations.find(m => m.version === version))
    .filter(Boolean);

  if (toRollback.length === 0) {
    console.log('No migrations to rollback.');
    return;
  }

  console.log(`Rolling back ${toRollback.length} migration(s):\n`);

  for (const migration of toRollback) {
    const mod = require(migration.path);

    console.log(`[${migration.version}] ${migration.name}...`);

    try {
      mod.down();
      console.log(`[${migration.version}] ROLLED BACK\n`);
    } catch (err) {
      console.error(`[${migration.version}] FAILED:`, err.message);
      throw err;
    }
  }

  // Update schema version
  const remaining = applied.filter(v => !toRollback.find(m => m.version === v));
  const newVersion = remaining.length > 0 ? Math.max(...remaining) : 0;
  setSchemaVersion(newVersion);

  console.log('Rollback complete!');
}

/**
 * Show migration status
 */
function migrateStatus() {
  const migrations = getMigrationFiles();
  const applied = getAppliedMigrations();
  const current = getSchemaVersion();

  console.log('\n=== Migration Status ===\n');
  console.log(`Current schema version: ${current}`);
  console.log('');

  console.log('Migrations:');
  for (const migration of migrations) {
    const status = applied.includes(migration.version) ? '✓' : ' ';
    const name = migration.name.padEnd(40);
    console.log(`  [${status}] ${migration.version}: ${name}`);
  }

  console.log('');
  console.log(`Pending: ${migrations.length - applied.length} migration(s)\n`);
}

/**
 * Create a new migration file
 * @param {string} name - Migration name
 */
function createMigration(name) {
  if (!name) {
    console.error('Usage: node migrate.js create <migration-name>');
    process.exit(1);
  }

  // Sanitize name
  const sanitizedName = name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  const existing = getMigrationFiles();
  const nextVersion = existing.length > 0 ? Math.max(...existing.map(m => m.version)) + 1 : 1;
  const filename = `${String(nextVersion).padStart(3, '0')}_${sanitizedName}.js`;
  const filepath = path.join(MIGRATIONS_DIR, filename);

  const template = `/**
 * Migration ${nextVersion}: ${name}
 */

const { queryRun, transaction } = require('../connection');

/**
 * Apply migration
 */
function up() {
  return transaction(() => {
    // TODO: Add migration logic here
    console.log('Migration ${nextVersion}: ${name}');
  });
}

/**
 * Rollback migration
 */
function down() {
  return transaction(() => {
    // TODO: Add rollback logic here
    console.log('Migration ${nextVersion}: Rolled back');
  });
}

module.exports = { up, down };
`;

  fs.writeFileSync(filepath, template, 'utf8');
  console.log(`Created migration: ${filename}`);
}

/**
 * Main CLI
 */
function main() {
  const command = process.argv[2];

  // Initialize connection
  getConnection();

  switch (command) {
    case 'up':
      migrateUp();
      break;
    case 'down':
      const count = parseInt(process.argv[3] || '1', 10);
      migrateDown(count);
      break;
    case 'status':
      migrateStatus();
      break;
    case 'create':
      createMigration(process.argv[3]);
      break;
    default:
      console.log('Database Migration Runner');
      console.log('');
      console.log('Usage: node migrate.js <command>');
      console.log('');
      console.log('Commands:');
      console.log('  up                  Run all pending migrations');
      console.log('  down [count]        Rollback last N migrations (default: 1)');
      console.log('  status              Show migration status');
      console.log('  create <name>       Create a new migration file');
  }
}

// Run if called directly
if (require.main === module) {
  main();
}

module.exports = {
  migrateUp,
  migrateDown,
  migrateStatus,
  createMigration
};
