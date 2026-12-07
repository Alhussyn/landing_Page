const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const jwt = require('jsonwebtoken');

const { getDb, closeDb } = require('../src/db/database');
const { getAuthConfig } = require('../src/config/auth-config');
const { hashPassword } = require('../src/utils/security');
const { createUser } = require('../src/repositories/user-repository');
const { createApp } = require('../server');

test('Phase 3 Authorization System: RBAC enforcement, customer isolation, admin-only routes, escalation prevention', async () => {
  const prevRateLimit = process.env.DISABLE_RATE_LIMIT;
  process.env.DISABLE_RATE_LIMIT = 'true';

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dvtch-p3-'));
  const dbPath = path.join(tempDir, 'phase3.db');
  const db = getDb(dbPath);
  const authConfig = getAuthConfig({
    JWT_ACCESS_SECRET: 'c'.repeat(64),
    JWT_ISSUER: 'dvtch-store',
    JWT_AUDIENCE: 'dvtch-web',
    JWT_ACCESS_TTL_SECONDS: '900'
  });

  // Server-side admin provisioning (never via public registration)
  const adminHash = await hashPassword('AdminPass123!');
  const adminUser = createUser(db, {
    firstName: 'Store',
    lastName: 'Admin',
    email: 'admin@dvtch.eg',
    passwordHash: adminHash,
    roleName: 'administrator'
  });

  const app = createApp({ db, authConfig });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Public storefront & payment config remain accessible
    const pubStore = await fetch(`${baseUrl}/creative/`);
    assert.equal(pubStore.status, 200);
    const pubCfg = await fetch(`${baseUrl}/api/payments/config`);
    assert.equal(pubCfg.status, 200);

    // 2. Anonymous requests to protected routes fail with 401
    assert.equal((await fetch(`${baseUrl}/api/account/profile`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/account/orders`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/admin/users`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/admin/orders`)).status, 401);

    // 3. Register two distinct customers (attempting admin injection must remain 'customer')
    const cust1Res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        firstName: 'Karim',
        lastName: 'Adel',
        email: 'karim@example.com',
        password: 'Customer123',
        role: 'administrator'
      })
    });
    assert.equal(cust1Res.status, 201);
    const cust1 = await cust1Res.json();
    assert.equal(cust1.user.role, 'customer');

    const cust2Res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        firstName: 'Salma',
        lastName: 'Nour',
        email: 'salma@example.com',
        password: 'Customer123'
      })
    });
    const cust2 = await cust2Res.json();

    // Cust1 places an order while signed in; Cust2 should NOT see Cust1's order
    const orderRes = await fetch(`${baseUrl}/api/payments/intention`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cust1.accessToken}`
      },
      body: JSON.stringify({
        cart: [{ id: 'dvtch-1973-hoodie', colorId: 'black', size: 'M', quantity: 1 }],
        customer: {
          firstName: 'Karim',
          lastName: 'Adel',
          email: 'karim@example.com',
          phone: '01012345678',
          governorate: 'Cairo',
          city: 'Maadi',
          address: '12 Road 9 Maadi'
        }
      })
    });
    assert.equal(orderRes.status, 200);
    const orderData = await orderRes.json();

    const cust1Orders = await (
      await fetch(`${baseUrl}/api/account/orders`, {
        headers: { Authorization: `Bearer ${cust1.accessToken}` }
      })
    ).json();
    assert.equal(cust1Orders.orders.length, 1);
    assert.equal(cust1Orders.orders[0].reference, orderData.reference);

    const cust2Orders = await (
      await fetch(`${baseUrl}/api/account/orders`, {
        headers: { Authorization: `Bearer ${cust2.accessToken}` }
      })
    ).json();
    assert.equal(cust2Orders.orders.length, 0);

    // 4. Customer must receive 403 Forbidden on ALL administrator endpoints
    assert.equal(
      (await fetch(`${baseUrl}/api/admin/users`, { headers: { Authorization: `Bearer ${cust1.accessToken}` } })).status,
      403
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/admin/users/${cust1.user.id}/role`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cust1.accessToken}` },
          body: JSON.stringify({ role: 'administrator' })
        })
      ).status,
      403
    );

    // 5. Tampered JWT claiming administrator role must be rejected (401)
    const tamperedToken = jwt.sign(
      { sub: cust1.user.id, role: 'administrator', roles: ['administrator'], typ: 'access' },
      'tampered-secret-000000000000000000000000',
      { algorithm: 'HS256', issuer: authConfig.issuer, audience: authConfig.audience, expiresIn: 300 }
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/admin/users`, { headers: { Authorization: `Bearer ${tamperedToken}` } })).status,
      401
    );

    // 6. Administrator login & admin operations succeed
    const adminLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@dvtch.eg', password: 'AdminPass123!' })
    });
    assert.equal(adminLoginRes.status, 200);
    const adminSession = await adminLoginRes.json();
    assert.equal(adminSession.user.role, 'administrator');

    const adminUsersRes = await fetch(`${baseUrl}/api/admin/users`, {
      headers: { Authorization: `Bearer ${adminSession.accessToken}` }
    });
    assert.equal(adminUsersRes.status, 200);
    const adminUsersData = await adminUsersRes.json();
    assert.equal(adminUsersData.users.length, 3);
    assert.ok(adminUsersData.users.every(u => u.password_hash === undefined));

    // Self-disable blocked for admin
    const selfDisable = await fetch(`${baseUrl}/api/admin/users/${adminUser.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminSession.accessToken}` },
      body: JSON.stringify({ status: 'disabled' })
    });
    assert.equal(selfDisable.status, 400);

    // Disable cust2 and confirm cust2 is immediately blocked from protected route
    const disableCust2 = await fetch(`${baseUrl}/api/admin/users/${cust2.user.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminSession.accessToken}` },
      body: JSON.stringify({ status: 'disabled' })
    });
    assert.equal(disableCust2.status, 200);
    assert.equal(
      (await fetch(`${baseUrl}/api/account/profile`, { headers: { Authorization: `Bearer ${cust2.accessToken}` } })).status,
      403
    );

    // Admin can list all orders
    const adminOrdersRes = await fetch(`${baseUrl}/api/admin/orders`, {
      headers: { Authorization: `Bearer ${adminSession.accessToken}` }
    });
    assert.equal(adminOrdersRes.status, 200);
    const adminOrders = await adminOrdersRes.json();
    assert.equal(adminOrders.orders.length, 1);
  } finally {
    await new Promise(resolve => server.close(resolve));
    closeDb(dbPath);
    fs.rmSync(tempDir, { recursive: true, force: true });
    if (prevRateLimit === undefined) delete process.env.DISABLE_RATE_LIMIT;
    else process.env.DISABLE_RATE_LIMIT = prevRateLimit;
  }
});
