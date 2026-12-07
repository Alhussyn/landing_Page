const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const jwt = require('jsonwebtoken');

const { getDb, closeDb } = require('../src/db/database');
const { getAuthConfig } = require('../src/config/auth-config');
const { updateUserStatus } = require('../src/repositories/user-repository');
const { createApp } = require('../server');

function extractCookieValue(setCookieHeaders, cookieName) {
  for (const line of setCookieHeaders || []) {
    if (line.startsWith(`${cookieName}=`)) {
      const valuePart = line.split(';')[0];
      return valuePart.slice(cookieName.length + 1);
    }
  }
  return '';
}

test('Phase 2 Auth Config: rejects missing, short, and placeholder JWT secrets', () => {
  assert.throws(() => getAuthConfig({}), /JWT_ACCESS_SECRET/);
  assert.throws(() => getAuthConfig({ JWT_ACCESS_SECRET: 'short' }), /at least 32/);
  assert.throws(
    () => getAuthConfig({ JWT_ACCESS_SECRET: 'replace_with_at_least_32_char_random_secret' }),
    /placeholder/i
  );

  const valid = getAuthConfig({
    JWT_ACCESS_SECRET: 'a'.repeat(48),
    JWT_ISSUER: 'dvtch-test',
    JWT_AUDIENCE: 'dvtch-web-test'
  });
  assert.equal(valid.issuer, 'dvtch-test');
  assert.equal(valid.audience, 'dvtch-web-test');
});

test('Phase 2 Auth API: register, login, refresh rotation & reuse detection, CSRF, disabled user, logout, /me', async () => {
  const prevRateLimit = process.env.DISABLE_RATE_LIMIT;
  process.env.DISABLE_RATE_LIMIT = 'true';

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dvtch-p2-'));
  const dbPath = path.join(tempDir, 'phase2.db');
  const db = getDb(dbPath);
  const authConfig = getAuthConfig({
    JWT_ACCESS_SECRET: 'b'.repeat(64),
    JWT_ISSUER: 'dvtch-store',
    JWT_AUDIENCE: 'dvtch-web',
    JWT_ACCESS_TTL_SECONDS: '900'
  });

  const app = createApp({ db, authConfig });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Invalid registration validation
    const badReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        firstName: 'A',
        lastName: 'B',
        email: 'not-an-email',
        password: 'short',
        confirmPassword: 'other'
      })
    });
    assert.equal(badReg.status, 400);
    const badRegJson = await badReg.json();
    assert.ok(badRegJson.fieldErrors?.email);

    // 2. Valid registration — attempts to inject role:'administrator' must be ignored
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        firstName: 'Nadia',
        lastName: 'Salem',
        email: 'Nadia.Salem@Example.com',
        phone: '+201012345678',
        password: 'Password123',
        confirmPassword: 'Password123',
        role: 'administrator',
        roles: ['administrator']
      })
    });
    assert.equal(regRes.status, 201);
    const regJson = await regRes.json();
    assert.equal(regJson.user.role, 'customer');
    assert.deepEqual(regJson.user.roles, ['customer']);
    assert.equal(regJson.user.phone, '01012345678');
    assert.ok(regJson.accessToken);
    assert.equal(regJson.user.password_hash, undefined);

    const regCookies = regRes.headers.getSetCookie();
    const initialRefresh = extractCookieValue(regCookies, authConfig.refreshCookieName);
    assert.ok(initialRefresh);
    assert.ok(regCookies.some(c => c.includes('HttpOnly') && c.includes('SameSite=Lax') && c.includes('Path=/api/auth')));

    // 3. Duplicate registration rejected
    const dupRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        firstName: 'Nadia',
        lastName: 'Salem',
        email: 'nadia.salem@example.com',
        password: 'Password123'
      })
    });
    assert.equal(dupRes.status, 409);

    // 4. GET /api/auth/me requires valid JWT
    const anonMe = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(anonMe.status, 401);

    const forgedJwt = jwt.sign(
      { sub: regJson.user.id, role: 'administrator', typ: 'access' },
      'wrong-secret-00000000000000000000000000',
      { algorithm: 'HS256', issuer: authConfig.issuer, audience: authConfig.audience, expiresIn: 60 }
    );
    const badSigMe = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${forgedJwt}` }
    });
    assert.equal(badSigMe.status, 401);

    const expiredJwt = jwt.sign(
      { sub: regJson.user.id, role: 'customer', typ: 'access' },
      authConfig.accessSecret,
      { algorithm: 'HS256', issuer: authConfig.issuer, audience: authConfig.audience, expiresIn: -10 }
    );
    const expiredMe = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${expiredJwt}` }
    });
    assert.equal(expiredMe.status, 401);

    const okMe = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${regJson.accessToken}` }
    });
    assert.equal(okMe.status, 200);
    const okMeJson = await okMe.json();
    assert.equal(okMeJson.user.id, regJson.user.id);

    // 5. Invalid login email & password
    const badLogin1 = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nobody@example.com', password: 'Password123' })
    });
    assert.equal(badLogin1.status, 401);

    const badLogin2 = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nadia.salem@example.com', password: 'WrongPassword1' })
    });
    assert.equal(badLogin2.status, 401);

    // 6. Valid login + Refresh CSRF check + Rotation + Reuse revocation
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nadia.salem@example.com', password: 'Password123', rememberMe: true })
    });
    assert.equal(loginRes.status, 200);
    const loginRefresh1 = extractCookieValue(loginRes.headers.getSetCookie(), authConfig.refreshCookieName);
    assert.ok(loginRefresh1);

    // Missing CSRF header must be blocked (403)
    const csrfMissing = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: `${authConfig.refreshCookieName}=${loginRefresh1}` }
    });
    assert.equal(csrfMissing.status, 403);

    // Cross-origin blocked (403)
    const csrfOrigin = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: {
        'X-Requested-With': 'DVTCH-Web',
        Origin: 'https://evil.example',
        Cookie: `${authConfig.refreshCookieName}=${loginRefresh1}`
      }
    });
    assert.equal(csrfOrigin.status, 403);

    // Valid rotation
    const refreshRes = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: {
        'X-Requested-With': 'DVTCH-Web',
        Cookie: `${authConfig.refreshCookieName}=${loginRefresh1}`
      }
    });
    assert.equal(refreshRes.status, 200);
    const refreshJson = await refreshRes.json();
    assert.ok(refreshJson.accessToken);
    const loginRefresh2 = extractCookieValue(refreshRes.headers.getSetCookie(), authConfig.refreshCookieName);
    assert.ok(loginRefresh2 && loginRefresh2 !== loginRefresh1);

    // Reuse of old loginRefresh1 MUST fail AND revoke the rotated loginRefresh2 family!
    const reuseRes = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: {
        'X-Requested-With': 'DVTCH-Web',
        Cookie: `${authConfig.refreshCookieName}=${loginRefresh1}`
      }
    });
    assert.equal(reuseRes.status, 401);

    const familyRevokedRes = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: {
        'X-Requested-With': 'DVTCH-Web',
        Cookie: `${authConfig.refreshCookieName}=${loginRefresh2}`
      }
    });
    assert.equal(familyRevokedRes.status, 401);

    // 7. Logout revokes active refresh token
    const loginRes2 = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nadia.salem@example.com', password: 'Password123' })
    });
    const sessionCookie = extractCookieValue(loginRes2.headers.getSetCookie(), authConfig.refreshCookieName);

    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: {
        'X-Requested-With': 'DVTCH-Web',
        Cookie: `${authConfig.refreshCookieName}=${sessionCookie}`
      }
    });
    assert.equal(logoutRes.status, 200);

    const afterLogoutRefresh = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: {
        'X-Requested-With': 'DVTCH-Web',
        Cookie: `${authConfig.refreshCookieName}=${sessionCookie}`
      }
    });
    assert.equal(afterLogoutRefresh.status, 401);

    // 8. Disabled account cannot log in or use existing access token
    updateUserStatus(db, regJson.user.id, 'disabled');
    const disabledLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nadia.salem@example.com', password: 'Password123' })
    });
    assert.equal(disabledLogin.status, 403);

    const disabledMe = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${refreshJson.accessToken}` }
    });
    assert.equal(disabledMe.status, 403);

    // 9. Static hardening: .env / data / src cannot be downloaded via HTTP
    const envFetch = await fetch(`${baseUrl}/.env`);
    assert.equal(envFetch.status, 404);
    const dbFetch = await fetch(`${baseUrl}/src/db/database.js`);
    assert.equal(dbFetch.status, 404);
  } finally {
    await new Promise(resolve => server.close(resolve));
    closeDb(dbPath);
    fs.rmSync(tempDir, { recursive: true, force: true });
    if (prevRateLimit === undefined) delete process.env.DISABLE_RATE_LIMIT;
    else process.env.DISABLE_RATE_LIMIT = prevRateLimit;
  }
});
