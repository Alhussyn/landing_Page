const { findPublicUserById } = require('../repositories/user-repository');
const { verifyAccessToken, AuthTokenError } = require('../services/token-service');

/**
 * Parses HTTP Cookie header safely into key/value map without extra dependencies.
 */
function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return out;
  const pairs = cookieHeader.split(';');
  for (const part of pairs) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

/**
 * Extracts Bearer token from Authorization header.
 */
function extractBearerToken(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

/**
 * Enforces same-origin + custom X-Requested-With header on cookie-authenticated POST endpoints (CSRF protection).
 */
function verifyCsrfProtection(req) {
  const customHeader = String(req.headers['x-requested-with'] || '').trim();
  if (customHeader !== 'DVTCH-Web') {
    return { ok: false, message: 'Missing required security request header.' };
  }

  const host = req.headers.host;
  const origin = req.headers.origin;
  const referer = req.headers.referer;

  if (origin && host) {
    try {
      const parsedOrigin = new URL(origin);
      if (parsedOrigin.host !== host) {
        return { ok: false, message: 'Cross-origin request blocked.' };
      }
    } catch {
      return { ok: false, message: 'Invalid request origin.' };
    }
  } else if (referer && host) {
    try {
      const parsedRef = new URL(referer);
      if (parsedRef.host !== host) {
        return { ok: false, message: 'Cross-origin request blocked.' };
      }
    } catch {
      return { ok: false, message: 'Invalid request referer.' };
    }
  }

  return { ok: true };
}

/**
 * Lightweight fixed-window in-memory rate limiter for auth endpoints.
 */
function createRateLimiter({ windowMs = 60_000, max = 30, keyPrefix = 'rl' } = {}) {
  const buckets = new Map();
  return function rateLimitMiddleware(req, res, next) {
    if (process.env.DISABLE_RATE_LIMIT === 'true') return next();
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    let entry = buckets.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
    }
    entry.count += 1;
    buckets.set(key, entry);

    if (buckets.size > 5000) {
      for (const [k, v] of buckets.entries()) {
        if (v.resetAt <= now) buckets.delete(k);
      }
    }

    if (entry.count > max) {
      return res.status(429).json({
        message: 'Too many authentication attempts. Please wait a moment and try again.'
      });
    }
    next();
  };
}

/**
 * Middleware factory creating authentication & authorization middleware bound to DB and authConfig.
 */
function createAuthMiddleware(db, authConfig) {
  function requireAuth(req, res, next) {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ message: 'Authentication required.' });
    }
    try {
      const claims = verifyAccessToken(token, authConfig);
      const user = findPublicUserById(db, claims.sub);
      if (!user) {
        return res.status(401).json({ message: 'Account not found.' });
      }
      if (user.status !== 'active') {
        return res.status(403).json({ message: 'This account is currently disabled.' });
      }
      req.auth = claims;
      req.user = user;
      next();
    } catch (error) {
      if (error instanceof AuthTokenError) {
        return res.status(error.status).json({ message: error.message, code: error.code });
      }
      return res.status(401).json({ message: 'Invalid authentication token.' });
    }
  }

  function optionalAuth(req, _res, next) {
    const token = extractBearerToken(req);
    if (!token) return next();
    try {
      const claims = verifyAccessToken(token, authConfig);
      const user = findPublicUserById(db, claims.sub);
      if (user && user.status === 'active') {
        req.auth = claims;
        req.user = user;
      }
    } catch {
      // Guest fallback remains intact when optional token is missing or expired.
    }
    next();
  }

  function requireRole(...allowedRoles) {
    return function roleGuard(req, res, next) {
      if (!req.user) {
        return res.status(401).json({ message: 'Authentication required.' });
      }
      const userRoles = Array.isArray(req.user.roles) ? req.user.roles : [];
      const authorized = allowedRoles.some(role => userRoles.includes(role));
      if (!authorized) {
        return res.status(403).json({ message: 'You do not have permission to perform this action.' });
      }
      next();
    };
  }

  function requireCsrf(req, res, next) {
    const check = verifyCsrfProtection(req);
    if (!check.ok) {
      return res.status(403).json({ message: check.message });
    }
    next();
  }

  return {
    requireAuth,
    optionalAuth,
    requireRole,
    requireCsrf
  };
}

module.exports = {
  parseCookies,
  extractBearerToken,
  verifyCsrfProtection,
  createRateLimiter,
  createAuthMiddleware
};
