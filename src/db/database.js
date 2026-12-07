const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const DEFAULT_DB_PATH = path.resolve(__dirname, '../../data/dvtch.db');
const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

const instances = new Map();

/**
 * Resolves the target SQLite file path from argument, env, or default data directory.
 */
function resolveDbPath(customPath) {
  if (customPath) return customPath;
  if (process.env.DB_PATH) return path.resolve(process.env.DB_PATH);
  return DEFAULT_DB_PATH;
}

/**
 * Executes a synchronous callback inside an explicit SQLite transaction.
 */
function runInTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn(db);
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback failure when transaction is already closed.
    }
    throw error;
  }
}

/**
 * Applies all pending SQL migrations in lexical order and records them in schema_migrations.
 */
function runMigrations(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  if (!fs.existsSync(MIGRATIONS_DIR)) return [];

  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter(name => name.endsWith('.sql'))
    .sort();

  const appliedRows = db.prepare('SELECT version FROM schema_migrations').all();
  const applied = new Set(appliedRows.map(row => row.version));
  const newlyApplied = [];

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    runInTransaction(db, () => {
      db.exec(sql);
      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
        file,
        new Date().toISOString()
      );
    });
    newlyApplied.push(file);
  }

  return newlyApplied;
}

/**
 * Opens (or returns cached) SQLite connection, configures integrity PRAGMAs, and applies migrations.
 */
function getDb(customPath) {
  const dbPath = resolveDbPath(customPath);
  if (instances.has(dbPath)) {
    return instances.get(dbPath);
  }

  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  runMigrations(db);
  instances.set(dbPath, db);
  return db;
}

/**
 * Closes a cached SQLite connection (used for clean shutdown and test teardown).
 */
function closeDb(customPath) {
  const dbPath = resolveDbPath(customPath);
  const db = instances.get(dbPath);
  if (db) {
    db.close();
    instances.delete(dbPath);
  }
}

module.exports = {
  getDb,
  closeDb,
  runMigrations,
  runInTransaction,
  resolveDbPath
};
