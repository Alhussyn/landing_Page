const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { getDb, closeDb } = require('../src/db/database');
const { getAuthConfig } = require('../src/config/auth-config');
const { getPaymentConfig } = require('../src/config/payment-config');
const { hashPassword } = require('../src/utils/security');
const { createUser } = require('../src/repositories/user-repository');
const orderRepo = require('../src/repositories/order-repository');
const { createApp } = require('../server');

test('Phase 1 Admin Dashboard API: RBAC, Date Filters, and Real Financial KPI Math', async () => {
  const prevRateLimit = process.env.DISABLE_RATE_LIMIT;
  process.env.DISABLE_RATE_LIMIT = 'true';

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dvtch-adm-p1-'));
  const dbPath = path.join(tempDir, 'adm.db');
  const db = getDb(dbPath);

  const authConfig = getAuthConfig({
    JWT_ACCESS_SECRET: 'adm-p1-secret-' + 'm'.repeat(48),
    JWT_ISSUER: 'dvtch-store',
    JWT_AUDIENCE: 'dvtch-web'
  });

  const paymentConfig = getPaymentConfig({
    INSTAPAY_RECIPIENT_NAME: 'DV TCH LLC',
    INSTAPAY_TRANSFER_DESTINATION: 'dvtch@instapay',
    MOBILE_WALLET_RECIPIENT_NAME: 'DV TCH Wallet',
    MOBILE_WALLET_NUMBER: '01099998888',
    WHATSAPP_BUSINESS_NUMBER: '+201099998888',
    PROOF_STORAGE_DIR: path.join(tempDir, 'proofs')
  });

  await createUser(db, {
    firstName: 'Admin', lastName: 'Boss', email: 'admin@dvtch.eg',
    passwordHash: await hashPassword('AdminPass123!'), roleName: 'administrator'
  });
  await createUser(db, {
    firstName: 'Customer', lastName: 'User', email: 'cust@dvtch.eg',
    passwordHash: await hashPassword('CustPass123!'), roleName: 'customer'
  });

  const now = new Date();
  const todayIso = now.toISOString();
  const oldDateIso = new Date(now.getTime() - 45 * 24 * 60 * 60 * 1000).toISOString();

  // 1. Paid InstaPay order today (695 EGP)
  orderRepo.saveOrder(db, {
    reference: 'ORD-P1-PAID',
    status: 'successful', verified: true, mode: 'manual_transfer',
    paymentMethod: 'INSTAPAY', paymentStatus: 'PAID', orderStatus: 'CONFIRMED', proofStatus: 'APPROVED',
    items: [{ id: 'dvtch-1973-hoodie', name: 'DVTCH Hoodie', colorId: 'black', displayName: 'Obsidian Black', size: 'L', quantity: 1, unitPrice: 675, lineTotal: 675 }],
    pricing: { total: 695, subtotal: 675, deliveryFee: 20 },
    customer: { firstName: 'A', lastName: 'B', email: 'a@b.eg', phone: '01011111111', governorate: 'Cairo', city: 'Maadi', address: 'St 1' },
    createdAt: todayIso, updatedAt: todayIso
  });

  // 2. Unpaid COD order today (1,370 EGP -> 2 hoodies)
  orderRepo.saveOrder(db, {
    reference: 'ORD-P1-COD',
    status: 'pending', verified: false, mode: 'cod',
    paymentMethod: 'COD', paymentStatus: 'UNPAID', orderStatus: 'PENDING_CONFIRMATION', proofStatus: 'NOT_REQUIRED',
    items: [{ id: 'dvtch-1973-hoodie', name: 'DVTCH Hoodie', colorId: 'white', displayName: 'Chalk White', size: 'M', quantity: 2, unitPrice: 675, lineTotal: 1350 }],
    pricing: { total: 1370, subtotal: 1350, deliveryFee: 20 },
    customer: { firstName: 'C', lastName: 'D', email: 'c@d.eg', phone: '01022222222', governorate: 'Giza', city: 'Dokki', address: 'St 2' },
    createdAt: todayIso, updatedAt: todayIso
  });

  // 3. Pending verification Wallet order today (695 EGP)
  orderRepo.saveOrder(db, {
    reference: 'ORD-P1-PEND',
    status: 'pending', verified: false, mode: 'manual_transfer',
    paymentMethod: 'MOBILE_WALLET', paymentStatus: 'PENDING_VERIFICATION', orderStatus: 'PENDING_VERIFICATION', proofStatus: 'SUBMITTED',
    proofFileKey: '11111111-1111-1111-1111-111111111111.png',
    items: [{ id: 'dvtch-1973-hoodie', name: 'DVTCH Hoodie', colorId: 'gray', displayName: 'Graphite Gray', size: 'XL', quantity: 1, unitPrice: 675, lineTotal: 675 }],
    pricing: { total: 695, subtotal: 675, deliveryFee: 20 },
    customer: { firstName: 'E', lastName: 'F', email: 'e@f.eg', phone: '01033333333', governorate: 'Alexandria', city: 'Smouha', address: 'St 3' },
    createdAt: todayIso, updatedAt: todayIso
  });

  // 4. Cancelled order today (695 EGP - excluded from Gross & Outstanding)
  orderRepo.saveOrder(db, {
    reference: 'ORD-P1-CANC',
    status: 'failed', verified: false, mode: 'cod',
    paymentMethod: 'COD', paymentStatus: 'UNPAID', orderStatus: 'CANCELLED', proofStatus: 'NOT_REQUIRED',
    items: [{ id: 'dvtch-1973-hoodie', name: 'DVTCH Hoodie', colorId: 'green', displayName: 'Olive Sage Green', size: 'S', quantity: 1, unitPrice: 675, lineTotal: 675 }],
    pricing: { total: 695, subtotal: 675, deliveryFee: 20 },
    customer: { firstName: 'G', lastName: 'H', email: 'g@h.eg', phone: '01044444444', governorate: 'Cairo', city: 'Zamalek', address: 'St 4' },
    createdAt: todayIso, updatedAt: todayIso
  });

  // 5. Historical order 45 days ago (695 EGP PAID -> outside 30d, inside all)
  orderRepo.saveOrder(db, {
    reference: 'ORD-P1-OLD',
    status: 'successful', verified: true, mode: 'manual_transfer',
    paymentMethod: 'INSTAPAY', paymentStatus: 'PAID', orderStatus: 'DELIVERED', proofStatus: 'APPROVED',
    items: [{ id: 'dvtch-1973-hoodie', name: 'DVTCH Hoodie', colorId: 'black', displayName: 'Obsidian Black', size: 'L', quantity: 1, unitPrice: 675, lineTotal: 675 }],
    pricing: { total: 695, subtotal: 675, deliveryFee: 20 },
    customer: { firstName: 'Old', lastName: 'Buy', email: 'old@b.eg', phone: '01055555555', governorate: 'Cairo', city: 'Heliopolis', address: 'St 5' },
    createdAt: oldDateIso, updatedAt: oldDateIso
  });

  const app = createApp({ db, authConfig, paymentConfig });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(res => server.once('listening', res));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Unauthenticated blocked
    const unauth = await fetch(`${baseUrl}/api/admin/dashboard`);
    assert.equal(unauth.status, 401);

    // 2. Customer role blocked
    const custLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'cust@dvtch.eg', password: 'CustPass123!' })
    }).then(r => r.json());
    const custResp = await fetch(`${baseUrl}/api/admin/dashboard`, {
      headers: { Authorization: `Bearer ${custLogin.accessToken}` }
    });
    assert.equal(custResp.status, 403);

    // 3. Admin login & 30d KPI validation
    const admLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@dvtch.eg', password: 'AdminPass123!' })
    }).then(r => r.json());
    const authHdr = { Authorization: `Bearer ${admLogin.accessToken}` };

    const d30 = await fetch(`${baseUrl}/api/admin/dashboard?range=30d`, { headers: authHdr }).then(r => r.json());
    assert.equal(d30.currency, 'EGP');
    assert.equal(d30.kpis.totalOrders, 4);
    assert.equal(d30.kpis.grossOrderValue, 695 + 1370 + 695); // excludes CANCELLED (695)
    assert.equal(d30.kpis.collectedAmount, 695); // ONLY verified PAID order
    assert.equal(d30.kpis.outstandingAmount, 1370 + 695); // COD + PENDING_VERIFICATION
    assert.equal(d30.kpis.outstandingBreakdown.codUncollected, 1370);
    assert.equal(d30.kpis.outstandingBreakdown.pendingVerification, 695);
    assert.equal(d30.kpis.refundedAmount, 0);
    assert.equal(d30.kpis.netCollected, 695);
    assert.equal(d30.ordersOverview.CONFIRMED, 1);
    assert.equal(d30.ordersOverview.PENDING, 2);
    assert.equal(d30.ordersOverview.CANCELLED, 1);
    assert.equal(d30.recentOrders.length, 4);

    // 4. All-time range includes the 45-day-old order
    const dAll = await fetch(`${baseUrl}/api/admin/dashboard?range=all`, { headers: authHdr }).then(r => r.json());
    assert.equal(dAll.kpis.totalOrders, 5);
    assert.equal(dAll.kpis.collectedAmount, 695 + 695);
    assert.equal(dAll.ordersOverview.DELIVERED, 1);

    // 5. Invalid custom date returns 400
    const badCustom = await fetch(`${baseUrl}/api/admin/dashboard?range=custom&start=2026-12-10&end=2026-12-01`, { headers: authHdr });
    assert.equal(badCustom.status, 400);

    // 6. Notifications endpoint lists pending verification proof
    const notif = await fetch(`${baseUrl}/api/admin/notifications`, { headers: authHdr }).then(r => r.json());
    assert.equal(notif.unreadCount, 1);
    assert.equal(notif.items[0].reference, 'ORD-P1-PEND');
  } finally {
    if (prevRateLimit === undefined) delete process.env.DISABLE_RATE_LIMIT;
    else process.env.DISABLE_RATE_LIMIT = prevRateLimit;
    server.close();
    closeDb(dbPath);
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
