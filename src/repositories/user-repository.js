const crypto = require('crypto');
const { runInTransaction } = require('../db/database');
const { cleanString, normalizeEmail } = require('../utils/security');

/**
 * Loads role names assigned to a given user ID.
 */
function getUserRoles(db, userId) {
  const rows = db
    .prepare(
      `SELECT r.name
       FROM roles r
       INNER JOIN user_roles ur ON ur.role_id = r.id
       WHERE ur.user_id = ?
       ORDER BY r.id ASC`
    )
    .all(userId);
  return rows.map(row => row.name);
}

/**
 * Converts a database user row + roles list into a safe public projection (never exposes password_hash).
 */
function toPublicUser(row, roles) {
  if (!row) return null;
  const resolvedRoles = roles && roles.length ? roles : ['customer'];
  const primaryRole = resolvedRoles.includes('administrator') ? 'administrator' : resolvedRoles[0];
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    phone: row.phone || null,
    status: row.status,
    role: primaryRole,
    roles: resolvedRoles,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

/**
 * Finds a user record by normalized email (including password_hash for internal auth checks).
 */
function findAuthUserByEmail(db, email) {
  const normalized = normalizeEmail(email);
  if (!normalized) return null;
  const row = db
    .prepare(
      `SELECT id, first_name, last_name, email, email_normalized, phone, password_hash, status, created_at, updated_at
       FROM users
       WHERE email_normalized = ?`
    )
    .get(normalized);
  if (!row) return null;
  return {
    ...row,
    roles: getUserRoles(db, row.id)
  };
}

/**
 * Finds a public user profile by ID.
 */
function findPublicUserById(db, userId) {
  const row = db
    .prepare(
      `SELECT id, first_name, last_name, email, phone, status, created_at, updated_at
       FROM users
       WHERE id = ?`
    )
    .get(userId);
  if (!row) return null;
  return toPublicUser(row, getUserRoles(db, row.id));
}

/**
 * Lists all registered users (safe public fields only) ordered newest first.
 */
function listPublicUsers(db) {
  const rows = db
    .prepare(
      `SELECT id, first_name, last_name, email, phone, status, created_at, updated_at
       FROM users
       ORDER BY created_at DESC`
    )
    .all();
  return rows.map(row => toPublicUser(row, getUserRoles(db, row.id)));
}

/**
 * Creates a new user account and assigns its initial role atomically inside a transaction.
 */
function createUser(db, { firstName, lastName, email, phone = null, passwordHash, roleName = 'customer' }) {
  const trimmedEmail = cleanString(email);
  const emailNormalized = normalizeEmail(trimmedEmail);
  const now = new Date().toISOString();
  const userId = crypto.randomUUID();

  return runInTransaction(db, () => {
    const roleRow = db.prepare('SELECT id, name FROM roles WHERE name = ?').get(roleName);
    if (!roleRow) {
      throw new Error(`Role "${roleName}" does not exist.`);
    }

    db.prepare(
      `INSERT INTO users (id, first_name, last_name, email, email_normalized, phone, password_hash, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`
    ).run(
      userId,
      cleanString(firstName),
      cleanString(lastName),
      trimmedEmail,
      emailNormalized,
      phone ? cleanString(phone) : null,
      passwordHash,
      now,
      now
    );

    db.prepare('INSERT INTO user_roles (user_id, role_id, assigned_at) VALUES (?, ?, ?)').run(
      userId,
      roleRow.id,
      now
    );

    return findPublicUserById(db, userId);
  });
}

/**
 * Assigns an additional role to an existing user (server-side administrative use only).
 */
function assignRoleToUser(db, userId, roleName) {
  const now = new Date().toISOString();
  return runInTransaction(db, () => {
    const roleRow = db.prepare('SELECT id FROM roles WHERE name = ?').get(roleName);
    if (!roleRow) throw new Error(`Role "${roleName}" does not exist.`);
    const userRow = db.prepare('SELECT id FROM users WHERE id = ?').get(userId);
    if (!userRow) return null;

    db.prepare('INSERT OR IGNORE INTO user_roles (user_id, role_id, assigned_at) VALUES (?, ?, ?)').run(
      userId,
      roleRow.id,
      now
    );
    db.prepare('UPDATE users SET updated_at = ? WHERE id = ?').run(now, userId);
    return findPublicUserById(db, userId);
  });
}

/**
 * Updates a user account's status ('active' or 'disabled').
 */
function updateUserStatus(db, userId, status) {
  if (status !== 'active' && status !== 'disabled') {
    throw new Error('Invalid account status.');
  }
  const now = new Date().toISOString();
  const result = db.prepare('UPDATE users SET status = ?, updated_at = ? WHERE id = ?').run(status, now, userId);
  if (!result.changes) return null;
  return findPublicUserById(db, userId);
}

module.exports = {
  getUserRoles,
  toPublicUser,
  findAuthUserByEmail,
  findPublicUserById,
  listPublicUsers,
  createUser,
  assignRoleToUser,
  updateUserStatus
};
