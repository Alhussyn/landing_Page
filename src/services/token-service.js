const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { runInTransaction } = require('../db/database');
const { generateOpaqueToken, hashToken } = require('../utils/security');
const { findPublicUserById } = require('../repositories/user-repository');

class AuthTokenError extends Error {
  constructor(message, status = 401, code = 'INVALID_TOKEN') {
    super(message);
    this.name = 'AuthTokenError';
    this.status = status;
    this.code = code;
  }
}

/**
 * Signs a short-lived HS256 JWT access token with strict issuer, audience, subject, and role claims.
 */
function signAccessToken(user, authConfig) {
  const payload = {
    sub: user.id,
    email: user.email,
    role: user.role,
    roles: user.roles,
    typ: 'access'
  };
  return jwt.sign(payload, authConfig.accessSecret, {
    algorithm: 'HS256',
    issuer: authConfig.issuer,
    audience: authConfig.audience,
    expiresIn: authConfig.accessTtlSeconds,
    jwtid: crypto.randomUUID()
  });
}

/**
 * Verifies a JWT access token signature, issuer, audience, expiration, and token type.
 */
function verifyAccessToken(token, authConfig) {
  try {
    const decoded = jwt.verify(String(token || ''), authConfig.accessSecret, {
      algorithms: ['HS256'],
      issuer: authConfig.issuer,
      audience: authConfig.audience
    });
    if (!decoded || decoded.typ !== 'access' || !decoded.sub) {
      throw new AuthTokenError('Invalid authentication token.', 401, 'INVALID_ACCESS_TOKEN');
    }
    return decoded;
  } catch (error) {
    if (error instanceof AuthTokenError) throw error;
    if (error.name === 'TokenExpiredError') {
      throw new AuthTokenError('Authentication session expired.', 401, 'ACCESS_TOKEN_EXPIRED');
    }
    throw new AuthTokenError('Invalid authentication token.', 401, 'INVALID_ACCESS_TOKEN');
  }
}

/**
 * Persists a new cryptographically random refresh token record (hashed at rest) and returns the raw secret.
 */
function issueRefreshToken(db, userId, authConfig, { rememberMe = false, familyId = null, userAgent = '', ipAddress = '' } = {}) {
  const rawToken = generateOpaqueToken(48);
  const tokenHash = hashToken(rawToken);
  const id = crypto.randomUUID();
  const resolvedFamilyId = familyId || crypto.randomUUID();
  const ttlDays = rememberMe ? authConfig.refreshRememberDays : authConfig.refreshTtlDays;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlDays * 24 * 60 * 60 * 1000).toISOString();

  db.prepare(
    `INSERT INTO refresh_tokens (
      id, user_id, family_id, token_hash, remember_me, expires_at, created_at, user_agent, ip_address
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    userId,
    resolvedFamilyId,
    tokenHash,
    rememberMe ? 1 : 0,
    expiresAt,
    now.toISOString(),
    String(userAgent || '').slice(0, 255),
    String(ipAddress || '').slice(0, 64)
  );

  return {
    id,
    familyId: resolvedFamilyId,
    rawToken,
    rememberMe: Boolean(rememberMe),
    expiresAt,
    maxAgeMs: ttlDays * 24 * 60 * 60 * 1000
  };
}

/**
 * Rotates an active refresh token atomically.
 * Detects reuse of revoked/already-rotated tokens and revokes the entire token family immediately.
 */
function rotateRefreshToken(db, rawToken, authConfig, { userAgent = '', ipAddress = '' } = {}) {
  if (!rawToken) {
    throw new AuthTokenError('Refresh session is missing.', 401, 'MISSING_REFRESH_TOKEN');
  }

  const tokenHash = hashToken(rawToken);
  const nowIso = new Date().toISOString();
  let pendingError = null;

  const result = runInTransaction(db, () => {
    const existing = db
      .prepare('SELECT * FROM refresh_tokens WHERE token_hash = ?')
      .get(tokenHash);

    if (!existing) {
      pendingError = new AuthTokenError('Invalid refresh session.', 401, 'INVALID_REFRESH_TOKEN');
      return null;
    }

    if (existing.revoked_at || existing.replaced_by_id) {
      // Reuse of a rotated/revoked token signals possible theft -> commit full family revocation.
      db.prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE family_id = ? AND revoked_at IS NULL').run(
        nowIso,
        existing.family_id
      );
      pendingError = new AuthTokenError('Refresh session is no longer valid. Please sign in again.', 401, 'TOKEN_REUSE_DETECTED');
      return null;
    }

    if (new Date(existing.expires_at).getTime() <= Date.now()) {
      db.prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE id = ?').run(nowIso, existing.id);
      pendingError = new AuthTokenError('Session expired. Please sign in again.', 401, 'REFRESH_TOKEN_EXPIRED');
      return null;
    }

    const user = findPublicUserById(db, existing.user_id);
    if (!user) {
      pendingError = new AuthTokenError('Account was not found.', 401, 'USER_NOT_FOUND');
      return null;
    }
    if (user.status !== 'active') {
      db.prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(
        nowIso,
        user.id
      );
      pendingError = new AuthTokenError('This account is currently disabled.', 403, 'ACCOUNT_DISABLED');
      return null;
    }

    const nextRefresh = issueRefreshToken(db, user.id, authConfig, {
      rememberMe: Boolean(existing.remember_me),
      familyId: existing.family_id,
      userAgent,
      ipAddress
    });

    db.prepare('UPDATE refresh_tokens SET revoked_at = ?, replaced_by_id = ? WHERE id = ?').run(
      nowIso,
      nextRefresh.id,
      existing.id
    );

    const accessToken = signAccessToken(user, authConfig);
    return {
      user,
      accessToken,
      expiresIn: authConfig.accessTtlSeconds,
      refresh: nextRefresh
    };
  });

  if (pendingError) {
    throw pendingError;
  }
  return result;
}

/**
 * Revokes a single refresh token (on explicit logout).
 */
function revokeRefreshToken(db, rawToken) {
  if (!rawToken) return false;
  const tokenHash = hashToken(rawToken);
  const nowIso = new Date().toISOString();
  const result = db
    .prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL')
    .run(nowIso, tokenHash);
  return result.changes > 0;
}

/**
 * Revokes all active refresh tokens belonging to a user (used when disabling an account).
 */
function revokeAllUserTokens(db, userId) {
  const nowIso = new Date().toISOString();
  db.prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(
    nowIso,
    userId
  );
}

module.exports = {
  AuthTokenError,
  signAccessToken,
  verifyAccessToken,
  issueRefreshToken,
  rotateRefreshToken,
  revokeRefreshToken,
  revokeAllUserTokens
};
