const crypto = require('crypto');

const SCRYPT_KEYLEN = 64;
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

/**
 * Trims a value safely into a string.
 */
function cleanString(value) {
  return String(value ?? '').trim();
}

/**
 * Normalizes an email address for lookup and case-insensitive uniqueness.
 */
function normalizeEmail(email) {
  return cleanString(email).toLowerCase();
}

/**
 * Normalizes optional Egyptian mobile numbers into canonical 01XXXXXXXXX format.
 */
function normalizeEgyptPhone(raw) {
  const text = cleanString(raw);
  if (!text) return null;
  const digits = text.replace(/[\s\-()]/g, '');
  if (/^\+20(1[0125]\d{8})$/.test(digits)) return `0${digits.slice(3)}`;
  if (/^20(1[0125]\d{8})$/.test(digits)) return `0${digits.slice(2)}`;
  if (/^01[0125]\d{8}$/.test(digits)) return digits;
  return undefined;
}

/**
 * Validates registration password strength: at least 8 chars with letter and digit.
 */
function validatePasswordStrength(password) {
  const value = String(password ?? '');
  if (value.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (value.length > 128) {
    return 'Password must not exceed 128 characters.';
  }
  if (!/[a-zA-Z]/.test(value) || !/\d/.test(value)) {
    return 'Password must include at least one letter and one number.';
  }
  return null;
}

/**
 * Hashes a plaintext password using scrypt with a fresh 16-byte cryptographic salt.
 */
function hashPassword(password) {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(String(password), salt, SCRYPT_KEYLEN, SCRYPT_OPTIONS, (err, derivedKey) => {
      if (err) return reject(err);
      resolve(`scrypt:${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

/**
 * Verifies a plaintext password against a stored scrypt hash using timing-safe comparison.
 */
function verifyPassword(password, storedHash) {
  return new Promise((resolve, reject) => {
    if (typeof storedHash !== 'string' || !storedHash.startsWith('scrypt:')) {
      return resolve(false);
    }
    const parts = storedHash.split(':');
    if (parts.length !== 3) return resolve(false);
    const [, salt, hexKey] = parts;
    const expected = Buffer.from(hexKey, 'hex');
    if (!expected.length) return resolve(false);

    crypto.scrypt(String(password ?? ''), salt, expected.length, SCRYPT_OPTIONS, (err, derivedKey) => {
      if (err) return reject(err);
      if (derivedKey.length !== expected.length) return resolve(false);
      resolve(crypto.timingSafeEqual(derivedKey, expected));
    });
  });
}

/**
 * Generates an opaque cryptographically random token encoded as base64url.
 */
function generateOpaqueToken(bytes = 48) {
  return crypto.randomBytes(bytes).toString('base64url');
}

/**
 * Computes a SHA-256 hex digest for storing refresh tokens safely at rest.
 */
function hashToken(token) {
  return crypto.createHash('sha256').update(String(token ?? '')).digest('hex');
}

module.exports = {
  cleanString,
  normalizeEmail,
  normalizeEgyptPhone,
  validatePasswordStrength,
  hashPassword,
  verifyPassword,
  generateOpaqueToken,
  hashToken
};
