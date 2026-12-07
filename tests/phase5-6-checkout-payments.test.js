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
const { createApp } = require('../server');

// Minimal valid 1x1 PNG binary buffer (real PNG magic bytes + header)
const VALID_PNG_BUFFER = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

// Minimal JPEG header bytes (> 16 bytes)
const VALID_JPEG_BUFFER = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]),
  Buffer.alloc(24, 0x11)
]);

test('Phases 3-6 Checkout Payments, Proof Storage, WhatsApp Follow-up & Admin Verification', async () => {
  const prevRateLimit = process.env.DISABLE_RATE_LIMIT;
  process.env.DISABLE_RATE_LIMIT = 'true';

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dvtch-pay-'));
  const dbPath = path.join(tempDir, 'pay.db');
  const proofDir = path.join(tempDir, 'private-proofs');
  const db = getDb(dbPath);

  const authConfig = getAuthConfig({
    JWT_ACCESS_SECRET: 'pay-test-secret-' + 'z'.repeat(48),
    JWT_ISSUER: 'dvtch-store',
    JWT_AUDIENCE: 'dvtch-web'
  });

  const paymentConfig = getPaymentConfig({
    INSTAPAY_RECIPIENT_NAME: 'DV TCH Trading LLC',
    INSTAPAY_TRANSFER_DESTINATION: 'dvtch@instapay',
    MOBILE_WALLET_RECIPIENT_NAME: 'DV TCH Wallet',
    MOBILE_WALLET_NUMBER: '01099998888',
    WHATSAPP_BUSINESS_NUMBER: '+201099998888',
    WHATSAPP_TOKEN_TTL_HOURS: '24',
    MAX_PROOF_UPLOAD_BYTES: String(5 * 1024 * 1024),
    PROOF_STORAGE_DIR: proofDir
  });

  const adminHash = await hashPassword('AdminPay123!');
  createUser(db, {
    firstName: 'Store',
    lastName: 'Admin',
    email: 'payadmin@dvtch.eg',
    passwordHash: adminHash,
    roleName: 'administrator'
  });

  const app = createApp({ db, authConfig, paymentConfig });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const sampleCart = [{ id: 'dvtch-1973-hoodie', colorId: 'black', size: 'M', quantity: 1 }];
  const sampleCustomer = {
    firstName: 'Hossam',
    lastName: 'Fathy',
    email: 'hossam@example.test',
    phone: '01012345678',
    governorate: 'Cairo',
    city: 'Maadi',
    address: '24 Road 9 Maadi Secret Apt 5'
  };

  try {
    // 1. Public payment config exposes non-secret transfer destinations
    const cfgRes = await (await fetch(`${baseUrl}/api/payments/config`)).json();
    assert.equal(cfgRes.instapay.destination, 'dvtch@instapay');
    assert.equal(cfgRes.mobileWallet.number, '01099998888');
    assert.equal(cfgRes.whatsapp.configured, true);

    // 2. Visa / Bank Card is rejected
    const cardRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cart: sampleCart, customer: sampleCustomer, paymentMethod: 'card' })
    });
    assert.equal(cardRes.status, 400);

    // 3. COD Order Creation + Idempotency + WhatsApp Redirect
    const codIdem = 'idem-cod-1';
    const codRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cart: sampleCart,
        customer: sampleCustomer,
        paymentMethod: 'COD',
        idempotencyKey: codIdem
      })
    });
    assert.equal(codRes.status, 201);
    const codData = await codRes.json();
    assert.equal(codData.order.paymentMethod, 'COD');
    assert.equal(codData.order.paymentStatus, 'UNPAID');
    assert.equal(codData.order.orderStatus, 'PENDING_CONFIRMATION');
    assert.equal(codData.order.proofStatus, 'NOT_REQUIRED');
    assert.equal(codData.order.verified, false);
    assert.equal(codData.order.pricing.total, 695);
    assert.ok(codData.whatsappFollowup?.redirectUrl);

    // Duplicate COD retry reuses same order reference
    const codRetry = await (
      await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cart: sampleCart,
          customer: sampleCustomer,
          paymentMethod: 'COD',
          idempotencyKey: codIdem
        })
      })
    ).json();
    assert.equal(codRetry.duplicatePrevented, true);
    assert.equal(codRetry.reference, codData.reference);

    // Proof upload on COD is rejected (400)
    const codProofForm = new FormData();
    codProofForm.append('proof', new Blob([VALID_PNG_BUFFER], { type: 'image/png' }), 'cod.png');
    const codProofTry = await fetch(`${baseUrl}/api/orders/${codData.reference}/proof`, {
      method: 'POST',
      body: codProofForm
    });
    assert.equal(codProofTry.status, 400);

    // WhatsApp follow-up redirect validates destination strictly & omits street address
    const waRes = await fetch(`${baseUrl}${codData.whatsappFollowup.redirectUrl}`, {
      redirect: 'manual'
    });
    assert.equal(waRes.status, 302);
    const location = waRes.headers.get('location');
    assert.ok(location.startsWith('https://wa.me/201099998888?text='));
    const decodedText = decodeURIComponent(location.split('text=')[1]);
    assert.ok(decodedText.includes(codData.reference));
    assert.ok(!decodedText.includes('24 Road 9 Maadi Secret Apt 5'));

    // 4. InstaPay Order -> Validation + Ownership + Proof Upload + Admin Approve
    const instIdem = 'idem-instapay-1';
    const instRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cart: sampleCart,
        customer: sampleCustomer,
        paymentMethod: 'INSTAPAY',
        idempotencyKey: instIdem
      })
    });
    assert.equal(instRes.status, 201);
    const instData = await instRes.json();
    assert.equal(instData.order.paymentStatus, 'UNPAID');
    assert.equal(instData.order.orderStatus, 'AWAITING_PAYMENT_PROOF');
    assert.equal(instData.order.proofStatus, 'REQUIRED');
    assert.ok(instData.uploadToken);

    // Unauthorized proof upload without uploadToken (403)
    const noAuthForm = new FormData();
    noAuthForm.append('proof', new Blob([VALID_PNG_BUFFER], { type: 'image/png' }), 'receipt.png');
    const unauthProofRes = await fetch(`${baseUrl}/api/orders/${instData.reference}/proof`, {
      method: 'POST',
      body: noAuthForm
    });
    assert.equal(unauthProofRes.status, 403);

    // Disguised text file claiming image/png rejected by magic-byte inspection (400)
    const fakeForm = new FormData();
    fakeForm.append('proof', new Blob([Buffer.from('not really a png image!')], { type: 'image/png' }), 'fake.png');
    const fakeProofRes = await fetch(`${baseUrl}/api/orders/${instData.reference}/proof`, {
      method: 'POST',
      headers: { 'x-upload-token': instData.uploadToken },
      body: fakeForm
    });
    assert.equal(fakeProofRes.status, 400);

    // Oversized > 5MB rejected (413)
    const bigBuf = Buffer.concat([VALID_PNG_BUFFER, Buffer.alloc(5 * 1024 * 1024 + 200)]);
    const bigForm = new FormData();
    bigForm.append('proof', new Blob([bigBuf], { type: 'image/png' }), 'huge.png');
    const bigProofRes = await fetch(`${baseUrl}/api/orders/${instData.reference}/proof`, {
      method: 'POST',
      headers: { 'x-upload-token': instData.uploadToken },
      body: bigForm
    });
    assert.equal(bigProofRes.status, 413);

    // Valid PNG proof upload succeeds
    const okForm = new FormData();
    okForm.append('proof', new Blob([VALID_PNG_BUFFER], { type: 'image/png' }), '../../evil.png');
    const okProofRes = await fetch(`${baseUrl}/api/orders/${instData.reference}/proof`, {
      method: 'POST',
      headers: { 'x-upload-token': instData.uploadToken },
      body: okForm
    });
    assert.equal(okProofRes.status, 200);
    const okProofData = await okProofRes.json();
    assert.equal(okProofData.order.proofStatus, 'SUBMITTED');
    assert.equal(okProofData.order.paymentStatus, 'PENDING_VERIFICATION');
    assert.equal(okProofData.order.verified, false);
    assert.equal(okProofData.order.proofFileKey, undefined);
    assert.ok(okProofData.whatsappFollowup?.redirectUrl);

    // Private file stored on disk using random UUID (not evil.png!)
    const savedFiles = fs.readdirSync(proofDir);
    assert.equal(savedFiles.length, 1);
    assert.ok(/^[0-9a-f-]+\.png$/.test(savedFiles[0]));

    // Register a customer and confirm customer CANNOT view admin proof or approve own order
    const custReg = await (
      await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName: 'Normal',
          lastName: 'Customer',
          email: 'cust-try@example.test',
          password: 'CustomerPass123'
        })
      })
    ).json();
    assert.equal(
      (
        await fetch(`${baseUrl}/api/admin/orders/${instData.reference}/proof`, {
          headers: { Authorization: `Bearer ${custReg.accessToken}` }
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/admin/orders/${instData.reference}/verify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custReg.accessToken}` },
          body: JSON.stringify({ decision: 'approve' })
        })
      ).status,
      403
    );

    // Admin signs in, views proof image bytes, and approves payment
    const adminLogin = await (
      await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'payadmin@dvtch.eg', password: 'AdminPay123!' })
      })
    ).json();

    const proofFetch = await fetch(`${baseUrl}/api/admin/orders/${instData.reference}/proof`, {
      headers: { Authorization: `Bearer ${adminLogin.accessToken}` }
    });
    assert.equal(proofFetch.status, 200);
    assert.equal(proofFetch.headers.get('content-type'), 'image/png');
    assert.equal(proofFetch.headers.get('x-content-type-options'), 'nosniff');
    const fetchedBuf = Buffer.from(await proofFetch.arrayBuffer());
    assert.equal(Buffer.compare(fetchedBuf, VALID_PNG_BUFFER), 0);

    const approveRes = await fetch(`${baseUrl}/api/admin/orders/${instData.reference}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminLogin.accessToken}` },
      body: JSON.stringify({ decision: 'approve', note: 'InstaPay TXN #88219 confirmed' })
    });
    assert.equal(approveRes.status, 200);
    const approvedData = await approveRes.json();
    assert.equal(approvedData.order.paymentStatus, 'PAID');
    assert.equal(approvedData.order.proofStatus, 'APPROVED');
    assert.equal(approvedData.order.orderStatus, 'CONFIRMED');
    assert.equal(approvedData.order.verified, true);
    assert.equal(approvedData.order.verifiedBy.email, 'payadmin@dvtch.eg');

    // 5. Mobile Wallet Order + JPEG Proof Upload + Admin Rejection
    const walRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cart: sampleCart,
        customer: sampleCustomer,
        paymentMethod: 'MOBILE_WALLET',
        idempotencyKey: 'idem-wallet-1'
      })
    });
    assert.equal(walRes.status, 201);
    const walData = await walRes.json();

    const jpegForm = new FormData();
    jpegForm.append('proof', new Blob([VALID_JPEG_BUFFER], { type: 'image/jpeg' }), 'wallet.jpg');
    const walProofRes = await fetch(`${baseUrl}/api/orders/${walData.reference}/proof`, {
      method: 'POST',
      headers: { 'x-upload-token': walData.uploadToken },
      body: jpegForm
    });
    assert.equal(walProofRes.status, 200);

    const rejectRes = await fetch(`${baseUrl}/api/admin/orders/${walData.reference}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminLogin.accessToken}` },
      body: JSON.stringify({ decision: 'reject', note: 'Amount does not match 695 EGP total.' })
    });
    assert.equal(rejectRes.status, 200);
    const rejectedData = await rejectRes.json();
    assert.equal(rejectedData.order.paymentStatus, 'REJECTED');
    assert.equal(rejectedData.order.proofStatus, 'REJECTED');
    assert.equal(rejectedData.order.orderStatus, 'REJECTED');
    assert.equal(rejectedData.order.verified, false);

    // 6. Expired WhatsApp follow-up token rejected with 410
    db.prepare('UPDATE whatsapp_followups SET expires_at = ? WHERE order_reference = ?').run(
      new Date(Date.now() - 60_000).toISOString(),
      codData.reference
    );
    const expiredWa = await fetch(`${baseUrl}${codData.whatsappFollowup.redirectUrl}`, {
      headers: { Accept: 'application/json' }
    });
    assert.equal(expiredWa.status, 410);
  } finally {
    await new Promise(resolve => server.close(resolve));
    closeDb(dbPath);
    fs.rmSync(tempDir, { recursive: true, force: true });
    if (prevRateLimit === undefined) delete process.env.DISABLE_RATE_LIMIT;
    else process.env.DISABLE_RATE_LIMIT = prevRateLimit;
  }
});

test('Phase 2-5 Production Placeholder Guard: disables unconfigured transfer destinations & shows WhatsApp fallback', async () => {
  const prevRateLimit = process.env.DISABLE_RATE_LIMIT;
  process.env.DISABLE_RATE_LIMIT = 'true';

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dvtch-prod-'));
  const dbPath = path.join(tempDir, 'prod.db');
  const db = getDb(dbPath);

  const authConfig = getAuthConfig({
    JWT_ACCESS_SECRET: 'prod-guard-secret-' + 'q'.repeat(45),
    JWT_ISSUER: 'dvtch-store',
    JWT_AUDIENCE: 'dvtch-web'
  });

  const paymentConfig = getPaymentConfig({
    NODE_ENV: 'production',
    INSTAPAY_RECIPIENT_NAME: 'REPLACE_WITH_REAL_INSTAPAY_RECIPIENT',
    INSTAPAY_TRANSFER_DESTINATION: 'REPLACE_WITH_REAL_INSTAPAY_DESTINATION',
    MOBILE_WALLET_RECIPIENT_NAME: 'REPLACE_WITH_REAL_MOBILE_WALLET_RECIPIENT',
    MOBILE_WALLET_NUMBER: 'REPLACE_WITH_REAL_MOBILE_WALLET_NUMBER',
    WHATSAPP_BUSINESS_NUMBER: 'REPLACE_WITH_REAL_WHATSAPP_NUMBER'
  });

  const app = createApp({ db, authConfig, paymentConfig });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const instTry = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cart: [{ id: 'dvtch-1973-hoodie', colorId: 'black', size: 'M', quantity: 1 }],
        customer: {
          firstName: 'Ali',
          lastName: 'Sami',
          email: 'ali@example.test',
          phone: '01012345678',
          governorate: 'Cairo',
          city: 'Maadi',
          address: '10 Nile Street Maadi'
        },
        paymentMethod: 'INSTAPAY'
      })
    });
    assert.equal(instTry.status, 503);

    // COD works in production even when WhatsApp is placeholder, and follow-up renders 503 fallback instead of invalid wa.me link
    const codOk = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cart: [{ id: 'dvtch-1973-hoodie', colorId: 'black', size: 'M', quantity: 1 }],
        customer: {
          firstName: 'Ali',
          lastName: 'Sami',
          email: 'ali@example.test',
          phone: '01012345678',
          governorate: 'Cairo',
          city: 'Maadi',
          address: '10 Nile Street Maadi'
        },
        paymentMethod: 'COD'
      })
    });
    assert.equal(codOk.status, 201);
    const codData = await codOk.json();
    assert.equal(codData.whatsappFollowup.configured, false);

    const waFallback = await fetch(`${baseUrl}${codData.whatsappFollowup.redirectUrl}`, {
      headers: { Accept: 'application/json' },
      redirect: 'manual'
    });
    assert.equal(waFallback.status, 503);
  } finally {
    await new Promise(resolve => server.close(resolve));
    closeDb(dbPath);
    fs.rmSync(tempDir, { recursive: true, force: true });
    if (prevRateLimit === undefined) delete process.env.DISABLE_RATE_LIMIT;
    else process.env.DISABLE_RATE_LIMIT = prevRateLimit;
  }
});
