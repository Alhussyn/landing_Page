const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { getDb, closeDb } = require('../src/db/database');
const { getAuthConfig } = require('../src/config/auth-config');
const { createMailService, startDevSmtpSink } = require('../src/services/mail-service');
const { hashToken } = require('../src/utils/security');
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

test('Phases 2-6 Connected Flow & Security: Registration -> Login -> SMTP Forgot/Reset -> Single-Use -> Session Revocation -> New Login', async () => {
  const prevRateLimit = process.env.DISABLE_RATE_LIMIT;
  process.env.DISABLE_RATE_LIMIT = 'true';

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dvtch-e2e-api-'));
  const dbPath = path.join(tempDir, 'isolated-e2e.db');
  const db = getDb(dbPath);
  const smtpSink = await startDevSmtpSink();
  const mailService = createMailService({
    smtpHost: smtpSink.host,
    smtpPort: smtpSink.port,
    from: 'no-reply@dvtch.test',
    isProduction: false
  });
  const authConfig = getAuthConfig({
    JWT_ACCESS_SECRET: 'e2e-test-signing-key-' + 'x'.repeat(45),
    JWT_ISSUER: 'dvtch-store',
    JWT_AUDIENCE: 'dvtch-web',
    JWT_ACCESS_TTL_SECONDS: '900'
  });

  const app = createApp({ db, authConfig, mailService });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const email = 'Journey.Customer@Example.test';
    const oldPassword = 'OldPassword123';
    const newPassword = 'NewPassword456';

    // 1. Register customer & inspect SQLite persistence
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        firstName: 'Youssef',
        lastName: 'Nabil',
        email,
        phone: '01099887766',
        password: oldPassword,
        confirmPassword: oldPassword
      })
    });
    assert.equal(regRes.status, 201);
    const regData = await regRes.json();
    assert.equal(regData.user.role, 'customer');

    const dbUser = db
      .prepare('SELECT id, email, email_normalized, password_hash, status FROM users WHERE id = ?')
      .get(regData.user.id);
    assert.ok(dbUser);
    assert.equal(dbUser.email_normalized, 'journey.customer@example.test');
    assert.ok(dbUser.password_hash.startsWith('scrypt:'));
    assert.ok(!dbUser.password_hash.includes(oldPassword));

    const initialHash = dbUser.password_hash;
    const preResetRefreshCookie = extractCookieValue(regRes.headers.getSetCookie(), authConfig.refreshCookieName);
    assert.ok(preResetRefreshCookie);

    // 2. Forgot password negative cases (invalid format / missing / unknown email)
    assert.equal(
      (
        await fetch(`${baseUrl}/api/auth/forgot-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'bad-email' })
        })
      ).status,
      400
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/auth/forgot-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({})
        })
      ).status,
      400
    );

    const unknownForgot = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'does.not.exist@example.test' })
    });
    assert.equal(unknownForgot.status, 200);
    const unknownBody = await unknownForgot.json();
    assert.equal(smtpSink.messages.length, 0);

    // 3. Forgot password for registered email -> uniform response & real SMTP delivery
    const validForgot = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: '  journey.customer@example.test ' })
    });
    assert.equal(validForgot.status, 200);
    const validBody = await validForgot.json();
    assert.equal(validBody.message, unknownBody.message);
    assert.equal(validBody.token, undefined);
    assert.equal(validBody.resetUrl, undefined);

    assert.equal(smtpSink.messages.length, 1);
    const firstMail = smtpSink.messages[0];
    assert.ok(firstMail.resetUrl?.startsWith(`${baseUrl}/reset-password/?token=`));
    const token1 = new URL(firstMail.resetUrl).searchParams.get('token');
    assert.ok(token1 && token1.length >= 32);

    // Confirm token stored hashed (not plaintext) in password_resets
    const prRow1 = db.prepare('SELECT * FROM password_resets WHERE token_hash = ?').get(hashToken(token1));
    assert.ok(prRow1);
    assert.equal(prRow1.used_at, null);
    assert.ok(new Date(prRow1.expires_at).getTime() > Date.now());

    // 4. Repeat reset request invalidates token1 and issues token2
    const secondForgot = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });
    assert.equal(secondForgot.status, 200);
    assert.equal(smtpSink.messages.length, 2);
    const token2 = new URL(smtpSink.messages[1].resetUrl).searchParams.get('token');
    assert.ok(token2 && token2 !== token1);

    // Old invalidated token1 must fail validation & reset
    assert.equal(
      (await fetch(`${baseUrl}/api/auth/reset-password/validate?token=${encodeURIComponent(token1)}`)).status,
      400
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/auth/reset-password/validate?token=${encodeURIComponent(token2)}`)).status,
      200
    );

    // 5. Expired token check (simulate DB expiry cleanly, verify rejection, then restore expiry for valid reset)
    const futureExpiry = db.prepare('SELECT expires_at FROM password_resets WHERE token_hash = ?').get(hashToken(token2)).expires_at;
    db.prepare('UPDATE password_resets SET expires_at = ? WHERE token_hash = ?').run(
      new Date(Date.now() - 60_000).toISOString(),
      hashToken(token2)
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/auth/reset-password/validate?token=${encodeURIComponent(token2)}`)).status,
      400
    );
    const expiredSubmit = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: token2, newPassword, confirmPassword: newPassword })
    });
    assert.equal(expiredSubmit.status, 400);

    // Restore valid expiry for token2
    db.prepare('UPDATE password_resets SET expires_at = ? WHERE token_hash = ?').run(futureExpiry, hashToken(token2));

    // 6. Weak/mismatched password rejected on reset
    const mismatchReset = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: token2, newPassword, confirmPassword: 'Different123' })
    });
    assert.equal(mismatchReset.status, 400);

    // 7. Successful password reset -> DB updated, token marked used, old refresh sessions revoked
    const resetRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: token2, newPassword, confirmPassword: newPassword })
    });
    assert.equal(resetRes.status, 200);

    const updatedUser = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(regData.user.id);
    assert.notEqual(updatedUser.password_hash, initialHash);
    assert.ok(updatedUser.password_hash.startsWith('scrypt:'));

    const usedPrRow = db.prepare('SELECT used_at FROM password_resets WHERE token_hash = ?').get(hashToken(token2));
    assert.ok(usedPrRow.used_at);

    // Single-use enforcement: second attempt with token2 MUST fail
    const reuseReset = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: token2, newPassword: 'AnotherPass789', confirmPassword: 'AnotherPass789' })
    });
    assert.equal(reuseReset.status, 400);

    // Pre-reset refresh token must now be revoked (401)
    const oldRefreshTry = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: {
        'X-Requested-With': 'DVTCH-Web',
        Cookie: `${authConfig.refreshCookieName}=${preResetRefreshCookie}`
      }
    });
    assert.equal(oldRefreshTry.status, 401);

    // 8. Old password rejected, new password succeeds
    const oldPwdLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: oldPassword })
    });
    assert.equal(oldPwdLogin.status, 401);

    const newPwdLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: newPassword })
    });
    assert.equal(newPwdLogin.status, 200);
    const newSession = await newPwdLogin.json();
    const profileRes = await fetch(`${baseUrl}/api/account/profile`, {
      headers: { Authorization: `Bearer ${newSession.accessToken}` }
    });
    assert.equal(profileRes.status, 200);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await smtpSink.close();
    closeDb(dbPath);
    fs.rmSync(tempDir, { recursive: true, force: true });
    if (prevRateLimit === undefined) delete process.env.DISABLE_RATE_LIMIT;
    else process.env.DISABLE_RATE_LIMIT = prevRateLimit;
  }
});

test('Phase 4.2 Forgot Password Rate Limit: throttles excessive reset requests with 429', async () => {
  const prevRateLimit = process.env.DISABLE_RATE_LIMIT;
  delete process.env.DISABLE_RATE_LIMIT;

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dvtch-rl-'));
  const dbPath = path.join(tempDir, 'rl.db');
  const db = getDb(dbPath);
  const mailService = createMailService({ sinkDir: path.join(tempDir, 'sink'), isProduction: false });
  const authConfig = getAuthConfig({
    JWT_ACCESS_SECRET: 'rate-limit-test-key-' + 'y'.repeat(45),
    JWT_ISSUER: 'dvtch-store',
    JWT_AUDIENCE: 'dvtch-web'
  });

  const app = createApp({ db, authConfig, mailService });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    for (let i = 0; i < 10; i += 1) {
      const res = await fetch(`${baseUrl}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: `user${i}@example.test` })
      });
      assert.equal(res.status, 200);
    }
    const throttled = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'user10@example.test' })
    });
    assert.equal(throttled.status, 429);
  } finally {
    await new Promise(resolve => server.close(resolve));
    closeDb(dbPath);
    fs.rmSync(tempDir, { recursive: true, force: true });
    if (prevRateLimit !== undefined) process.env.DISABLE_RATE_LIMIT = prevRateLimit;
  }
});
