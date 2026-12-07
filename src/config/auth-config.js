const INSECURE_PATTERNS = ['replace_me', 'replace_with', 'changeme', 'dev-secret', 'default-secret'];

function parsePositiveInt(raw, fallback) {
  const num = Number.parseInt(raw, 10);
  return Number.isFinite(num) && num > 0 ? num : fallback;
}

/**
 * Validates and returns runtime JWT and cookie authentication configuration.
 * Fails fast when signing secrets are missing, short, or set to placeholder strings.
 */
function getAuthConfig(env = process.env) {
  const accessSecret = String(env.JWT_ACCESS_SECRET || '').trim();
  const lower = accessSecret.toLowerCase();

  if (!accessSecret) {
    throw new Error(
      'FATAL: JWT_ACCESS_SECRET environment variable is required. Generate at least 32 random characters in .env.'
    );
  }
  if (accessSecret.length < 32) {
    throw new Error('FATAL: JWT_ACCESS_SECRET must be at least 32 characters long.');
  }
  if (INSECURE_PATTERNS.some(pattern => lower.includes(pattern))) {
    throw new Error('FATAL: JWT_ACCESS_SECRET cannot use an insecure placeholder value.');
  }

  const issuer = String(env.JWT_ISSUER || 'dvtch-store').trim() || 'dvtch-store';
  const audience = String(env.JWT_AUDIENCE || 'dvtch-web').trim() || 'dvtch-web';
  const accessTtlSeconds = parsePositiveInt(env.JWT_ACCESS_TTL_SECONDS, 900);
  const refreshTtlDays = parsePositiveInt(env.REFRESH_TOKEN_TTL_DAYS, 7);
  const refreshRememberDays = Math.max(
    refreshTtlDays,
    parsePositiveInt(env.REFRESH_TOKEN_REMEMBER_DAYS, 30)
  );

  return {
    accessSecret,
    issuer,
    audience,
    accessTtlSeconds,
    refreshTtlDays,
    refreshRememberDays,
    refreshCookieName: 'dvtch_refresh',
    refreshCookiePath: '/api/auth',
    isProduction: env.NODE_ENV === 'production'
  };
}

module.exports = {
  getAuthConfig
};
