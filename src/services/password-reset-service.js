const crypto = require('crypto');
const { runInTransaction } = require('../db/database');
const {
  cleanString,
  normalizeEmail,
  validatePasswordStrength,
  hashPassword,
  generateOpaqueToken,
  hashToken
} = require('../utils/security');
const { findAuthUserByEmail } = require('../repositories/user-repository');
const { AuthServiceError } = require('./auth-service');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GENERIC_RESET_REQUEST_MESSAGE =
  'If an account exists for that email address, password reset instructions have been sent.';
const INVALID_RESET_TOKEN_MESSAGE =
  'This password reset link is invalid or has expired. Please request a new one.';

function getResetTtlMinutes() {
  const parsed = Number.parseInt(process.env.PASSWORD_RESET_TTL_MINUTES || '15', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 15;
}

/**
 * Initiates a password reset request without ever revealing whether the email exists.
 */
async function requestPasswordReset(db, mailService, { email, appBaseUrl, ipAddress = '' }) {
  const cleanEmail = cleanString(email);
  if (!EMAIL_RE.test(cleanEmail) || cleanEmail.length > 254) {
    throw new AuthServiceError('Please enter a valid email address.', 400, {
      email: 'Please enter a valid email address.'
    });
  }

  const normalized = normalizeEmail(cleanEmail);
  const user = findAuthUserByEmail(db, normalized);

  if (!user || user.status !== 'active') {
    return { ok: true, message: GENERIC_RESET_REQUEST_MESSAGE };
  }

  const ttlMinutes = getResetTtlMinutes();
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawToken);
  const resetId = crypto.randomUUID();
  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + ttlMinutes * 60 * 1000).toISOString();

  runInTransaction(db, () => {
    // Invalidate prior unused reset tokens for this user before issuing a new one.
    db.prepare('UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL').run(
      nowIso,
      user.id
    );
    db.prepare(
      `INSERT INTO password_resets (id, user_id, token_hash, expires_at, used_at, created_at, request_ip)
       VALUES (?, ?, ?, ?, NULL, ?, ?)`
    ).run(resetId, user.id, tokenHash, expiresAt, nowIso, String(ipAddress || '').slice(0, 64));
  });

  const base = String(appBaseUrl || '').replace(/\/+$/, '');
  const resetUrl = `${base}/reset-password/?token=${encodeURIComponent(rawToken)}`;

  await mailService.sendPasswordResetEmail({
    to: user.email,
    firstName: user.first_name,
    resetUrl,
    expiresMinutes: ttlMinutes
  });

  return { ok: true, message: GENERIC_RESET_REQUEST_MESSAGE };
}

/**
 * Validates whether a reset token exists, is unused, not expired, and belongs to an active user.
 */
function inspectResetToken(db, rawToken) {
  const token = cleanString(rawToken);
  if (!token || token.length < 20) {
    return { valid: false, reason: 'INVALID' };
  }
  const tokenHash = hashToken(token);
  const row = db
    .prepare(
      `SELECT pr.id, pr.user_id, pr.expires_at, pr.used_at, u.status AS user_status
       FROM password_resets pr
       INNER JOIN users u ON u.id = pr.user_id
       WHERE pr.token_hash = ?`
    )
    .get(tokenHash);

  if (!row) return { valid: false, reason: 'NOT_FOUND' };
  if (row.used_at) return { valid: false, reason: 'USED' };
  if (new Date(row.expires_at).getTime() <= Date.now()) return { valid: false, reason: 'EXPIRED' };
  if (row.user_status !== 'active') return { valid: false, reason: 'INACTIVE_ACCOUNT' };
  return { valid: true };
}

/**
 * Resets a user's password atomically using a single-use token, hashes with scrypt,
 * marks the token used, and revokes all existing active refresh sessions.
 */
async function resetPasswordWithToken(db, { token, newPassword, confirmPassword }) {
  const rawToken = cleanString(token);
  const pwd = String(newPassword ?? '');
  const fieldErrors = {};

  if (!rawToken || rawToken.length < 20) {
    throw new AuthServiceError(INVALID_RESET_TOKEN_MESSAGE, 400);
  }

  const pwdIssue = validatePasswordStrength(pwd);
  if (pwdIssue) {
    fieldErrors.newPassword = pwdIssue;
  }
  if (confirmPassword !== undefined && String(confirmPassword) !== pwd) {
    fieldErrors.confirmPassword = 'Passwords do not match.';
  }
  if (Object.keys(fieldErrors).length > 0) {
    throw new AuthServiceError(Object.values(fieldErrors)[0], 400, fieldErrors);
  }

  // Compute scrypt hash before opening the SQLite write transaction.
  const newPasswordHash = await hashPassword(pwd);
  const tokenHash = hashToken(rawToken);
  const nowIso = new Date().toISOString();
  let pendingError = null;

  runInTransaction(db, () => {
    const row = db
      .prepare(
        `SELECT pr.id, pr.user_id, pr.expires_at, pr.used_at, u.status AS user_status
         FROM password_resets pr
         INNER JOIN users u ON u.id = pr.user_id
         WHERE pr.token_hash = ?`
      )
      .get(tokenHash);

    if (!row || row.used_at || new Date(row.expires_at).getTime() <= Date.now() || row.user_status !== 'active') {
      pendingError = new AuthServiceError(INVALID_RESET_TOKEN_MESSAGE, 400);
      return;
    }

    const markUsed = db
      .prepare('UPDATE password_resets SET used_at = ? WHERE id = ? AND used_at IS NULL')
      .run(nowIso, row.id);
    if (markUsed.changes !== 1) {
      pendingError = new AuthServiceError(INVALID_RESET_TOKEN_MESSAGE, 400);
      return;
    }

    db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
      newPasswordHash,
      nowIso,
      row.user_id
    );

    // Revoke all existing refresh sessions on password change so old tokens cannot mint new JWTs.
    db.prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(
      nowIso,
      row.user_id
    );
  });

  if (pendingError) {
    throw pendingError;
  }

  return {
    ok: true,
    message: 'Your password has been updated. Please sign in with your new password.'
  };
}

module.exports = {
  GENERIC_RESET_REQUEST_MESSAGE,
  INVALID_RESET_TOKEN_MESSAGE,
  requestPasswordReset,
  inspectResetToken,
  resetPasswordWithToken
};
