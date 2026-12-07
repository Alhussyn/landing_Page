const {
  cleanString,
  normalizeEmail,
  normalizeEgyptPhone,
  validatePasswordStrength,
  hashPassword,
  verifyPassword
} = require('../utils/security');
const {
  createUser,
  findAuthUserByEmail,
  toPublicUser
} = require('../repositories/user-repository');
const { signAccessToken, issueRefreshToken } = require('./token-service');

// Constant-cost scrypt dummy hash to equalize timing when login email does not exist.
const DUMMY_PASSWORD_HASH =
  'scrypt:00000000000000000000000000000000:' + '0'.repeat(128);

class AuthServiceError extends Error {
  constructor(message, status = 400, fieldErrors = null) {
    super(message);
    this.name = 'AuthServiceError';
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Validates registration input and returns clean normalized fields or throws structured field errors.
 */
function validateRegistrationPayload(payload = {}) {
  const firstName = cleanString(payload.firstName);
  const lastName = cleanString(payload.lastName);
  const email = cleanString(payload.email);
  const phoneInput = cleanString(payload.phone);
  const password = String(payload.password ?? '');
  const confirmPassword = payload.confirmPassword !== undefined ? String(payload.confirmPassword) : undefined;
  const fieldErrors = {};

  if (firstName.length < 2 || firstName.length > 60) {
    fieldErrors.firstName = 'First name must be between 2 and 60 characters.';
  }
  if (lastName.length < 2 || lastName.length > 60) {
    fieldErrors.lastName = 'Last name must be between 2 and 60 characters.';
  }
  if (!EMAIL_RE.test(email) || email.length > 254) {
    fieldErrors.email = 'Please enter a valid email address.';
  }

  let normalizedPhone = null;
  if (phoneInput) {
    normalizedPhone = normalizeEgyptPhone(phoneInput);
    if (!normalizedPhone) {
      fieldErrors.phone = 'Enter a valid Egyptian mobile number (e.g. 010XXXXXXXX) or leave blank.';
    }
  }

  const passwordIssue = validatePasswordStrength(password);
  if (passwordIssue) {
    fieldErrors.password = passwordIssue;
  }
  if (confirmPassword !== undefined && confirmPassword !== password) {
    fieldErrors.confirmPassword = 'Passwords do not match.';
  }

  if (Object.keys(fieldErrors).length > 0) {
    const firstMsg = Object.values(fieldErrors)[0];
    throw new AuthServiceError(firstMsg, 400, fieldErrors);
  }

  return {
    firstName,
    lastName,
    email,
    emailNormalized: normalizeEmail(email),
    phone: normalizedPhone,
    password,
    rememberMe: Boolean(payload.rememberMe)
  };
}

/**
 * Registers a new customer account in SQLite and issues initial access + refresh tokens.
 * Client-supplied roles are strictly ignored; public registration always assigns 'customer'.
 */
async function registerCustomer(db, authConfig, payload, meta = {}) {
  const input = validateRegistrationPayload(payload);

  const existing = findAuthUserByEmail(db, input.emailNormalized);
  if (existing) {
    throw new AuthServiceError('An account with this email address already exists.', 409, {
      email: 'An account with this email address already exists.'
    });
  }

  const passwordHash = await hashPassword(input.password);
  let user;
  try {
    user = createUser(db, {
      firstName: input.firstName,
      lastName: input.lastName,
      email: input.email,
      phone: input.phone,
      passwordHash,
      roleName: 'customer'
    });
  } catch (error) {
    if (/UNIQUE/i.test(error.message)) {
      throw new AuthServiceError('An account with this email address already exists.', 409, {
        email: 'An account with this email address already exists.'
      });
    }
    throw error;
  }

  const accessToken = signAccessToken(user, authConfig);
  const refresh = issueRefreshToken(db, user.id, authConfig, {
    rememberMe: input.rememberMe,
    userAgent: meta.userAgent,
    ipAddress: meta.ipAddress
  });

  return {
    user,
    accessToken,
    expiresIn: authConfig.accessTtlSeconds,
    refresh
  };
}

/**
 * Authenticates an existing user against SQLite, verifies scrypt password & account status, and issues tokens.
 */
async function loginUser(db, authConfig, payload = {}, meta = {}) {
  const email = cleanString(payload.email);
  const password = String(payload.password ?? '');
  const rememberMe = Boolean(payload.rememberMe);
  const fieldErrors = {};

  if (!EMAIL_RE.test(email)) {
    fieldErrors.email = 'Please enter a valid email address.';
  }
  if (!password) {
    fieldErrors.password = 'Please enter your password.';
  }
  if (Object.keys(fieldErrors).length > 0) {
    throw new AuthServiceError(Object.values(fieldErrors)[0], 400, fieldErrors);
  }

  const record = findAuthUserByEmail(db, email);
  if (!record) {
    // Perform dummy verification to prevent observable user-enumeration timing differences.
    await verifyPassword(password, DUMMY_PASSWORD_HASH).catch(() => false);
    throw new AuthServiceError('Invalid email or password.', 401);
  }

  const valid = await verifyPassword(password, record.password_hash);
  if (!valid) {
    throw new AuthServiceError('Invalid email or password.', 401);
  }

  if (record.status !== 'active') {
    throw new AuthServiceError('This account is disabled. Please contact customer support.', 403);
  }

  const user = toPublicUser(record, record.roles);
  const accessToken = signAccessToken(user, authConfig);
  const refresh = issueRefreshToken(db, user.id, authConfig, {
    rememberMe,
    userAgent: meta.userAgent,
    ipAddress: meta.ipAddress
  });

  return {
    user,
    accessToken,
    expiresIn: authConfig.accessTtlSeconds,
    refresh
  };
}

module.exports = {
  AuthServiceError,
  validateRegistrationPayload,
  registerCustomer,
  loginUser
};
