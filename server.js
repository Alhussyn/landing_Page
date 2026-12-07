require('dotenv').config();
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const config = require('./config/store-config');
const { getDb, runInTransaction } = require('./src/db/database');
const { getAuthConfig } = require('./src/config/auth-config');
const { getPaymentConfig, publicPaymentConfigView } = require('./src/config/payment-config');
const { createAuthMiddleware } = require('./src/middleware/auth-middleware');
const { createAuthRouter } = require('./src/routes/auth-routes');
const { createAccountRouter } = require('./src/routes/account-routes');
const { createAdminRouter } = require('./src/routes/admin-routes');
const { createMailService } = require('./src/services/mail-service');
const { storeProofBuffer, deleteProofFile } = require('./src/services/proof-storage');
const { createWhatsappFollowup, resolveWhatsappFollowup } = require('./src/services/whatsapp-service');
const { generateOpaqueToken, hashToken } = require('./src/utils/security');
const orderRepo = require('./src/repositories/order-repository');

const requiredPaymob = [
  'PAYMOB_SECRET_KEY',
  'PAYMOB_PUBLIC_KEY',
  'PAYMOB_CARD_INTEGRATION_ID',
  'PAYMOB_WALLET_INTEGRATION_ID',
  'PAYMOB_HMAC_SECRET',
  'APP_BASE_URL'
];

const clean = value => String(value ?? '').trim();
const toInt = value => Number.parseInt(value, 10);

function paymobConfigured() {
  return requiredPaymob.every(key => process.env[key] && !process.env[key].includes('replace_me'));
}

function sandboxAllowed() {
  return !paymobConfigured() && process.env.NODE_ENV !== 'production';
}

function publicOrderView(order) {
  return {
    reference: order.reference,
    status: order.status,
    verified: order.verified,
    mode: order.mode,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus || (order.verified ? 'PAID' : 'UNPAID'),
    orderStatus: order.orderStatus || (order.verified ? 'CONFIRMED' : 'PENDING_CONFIRMATION'),
    proofStatus: order.proofStatus || 'NOT_REQUIRED',
    proofSubmittedAt: order.proofSubmittedAt || null,
    verifiedAt: order.verifiedAt || null,
    verificationNote: order.verificationNote || null,
    transactionId: order.transactionId || null,
    failureReason: order.failureReason || null,
    items: order.items,
    pricing: order.pricing,
    customer: {
      firstName: order.customer.firstName,
      lastName: order.customer.lastName,
      email: order.customer.email,
      phone: order.customer.phone,
      governorate: order.customer.governorate,
      city: order.customer.city,
      address: order.customer.address
    },
    createdAt: order.createdAt,
    updatedAt: order.updatedAt
  };
}

function timingSafeHexEqual(aHex, bHex) {
  if (!aHex || !bHex) return false;
  const a = Buffer.from(String(aHex), 'utf8');
  const b = Buffer.from(String(bHex), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const VALID_PAYMENT_METHODS = new Set(['COD', 'INSTAPAY', 'MOBILE_WALLET']);

function normalizePaymentMethod(raw, fallback = null) {
  const text = clean(raw).toUpperCase();
  if (!text && fallback) return fallback;
  if (VALID_PAYMENT_METHODS.has(text)) return text;
  return null;
}

function renderWhatsappFallbackHtml({ statusCode, title, message, orderReference }) {
  const safeRef = String(orderReference || '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const safeTitle = String(title).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const safeMsg = String(message).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>DVTCH — WhatsApp Follow-up (${statusCode})</title></head><body style="margin:0;min-height:100vh;display:grid;place-items:center;padding:20px;background:#E8E2D6;color:#17201D;font-family:'DM Sans',Arial,sans-serif"><main style="max-width:520px;width:100%;background:#FFFFFF;border:1px solid #D8D2C8;border-radius:20px;padding:32px;text-align:center"><p style="margin:0 0 8px;font:600 12px/1 monospace;letter-spacing:0.12em;text-transform:uppercase;color:#EF4F2B">DVTCH Order Support</p><h1 style="margin:0 0 12px;font-size:1.5rem">${safeTitle}</h1><p style="margin:0 0 18px;color:#45484A;line-height:1.6">${safeMsg}</p>${safeRef ? `<p style="margin:0 0 18px;font:600 14px/1.4 monospace">Order Reference: #${safeRef}</p>` : ''}<p style="margin:0 0 22px;font-size:0.9rem;color:#45484A">Customer Support: ${config.policies.support.phone} · ${config.policies.support.email}</p><a href="/creative/" style="display:inline-block;padding:12px 22px;border-radius:12px;background:#17201D;color:#FFFFFF;text-decoration:none;font-weight:600">Return to Store</a></main></body></html>`;
}

function normalizeEgyptPhone(raw) {
  const digits = clean(raw).replace(/[\s\-()]/g, '');
  if (/^\+20(1[0125]\d{8})$/.test(digits)) return `0${digits.slice(3)}`;
  if (/^20(1[0125]\d{8})$/.test(digits)) return `0${digits.slice(2)}`;
  if (/^01[0125]\d{8}$/.test(digits)) return digits;
  return null;
}

function validateAndPriceCart(cart) {
  if (!Array.isArray(cart) || !cart.length) {
    throw new Error('Your shopping bag is empty.');
  }
  const validColorMap = new Map(config.product.colors.map(c => [c.id, c]));
  const items = cart.map(line => {
    const id = clean(line.id);
    const colorId = clean(line.colorId || line.color).toLowerCase();
    const colorObj = validColorMap.get(colorId);
    const size = clean(line.size).toUpperCase();
    const quantity = toInt(line.quantity);
    if (id !== config.product.id) {
      throw new Error('Invalid product selected.');
    }
    if (!colorObj) {
      throw new Error('Please select a valid hoodie color (White, Black, Gray, or Green).');
    }
    if (!config.product.sizes.includes(size)) {
      throw new Error('Please select a valid hoodie size.');
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
      throw new Error('Item quantity must be between 1 and 10.');
    }
    return {
      id: config.product.id,
      name: config.product.name,
      colorId: colorObj.id,
      color: colorObj.name,
      displayName: colorObj.displayName,
      size,
      quantity,
      unitOriginalPrice: config.pricing.originalPrice,
      unitPrice: config.pricing.finalPrice,
      lineTotal: config.pricing.finalPrice * quantity,
      image: colorObj.images[0].src
    };
  });

  const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0);
  const originalSubtotal = config.pricing.originalPrice * totalUnits;
  const discountAmount = config.pricing.savingsPerUnit * totalUnits;
  const subtotal = config.pricing.finalPrice * totalUnits;
  const deliveryFee = config.pricing.deliveryFee;
  const total = subtotal + deliveryFee;

  return { items, totalUnits, originalSubtotal, discountAmount, subtotal, deliveryFee, total };
}

function verifyPaymobHmac(payload, received) {
  if (!received || !process.env.PAYMOB_HMAC_SECRET) return false;
  const source = payload?.obj || payload;
  const fields = [
    'amount_cents', 'created_at', 'currency', 'error_occured', 'has_parent_transaction',
    'id', 'integration_id', 'is_3d_secure', 'is_auth', 'is_capture', 'is_refunded',
    'is_standalone_payment', 'is_voided', 'order.id', 'owner', 'pending',
    'source_data.pan', 'source_data.sub_type', 'source_data.type', 'success'
  ];
  const value = fields.map(field => field.split('.').reduce((obj, key) => obj?.[key], source) ?? '').join('');
  const signature = crypto.createHmac('sha512', process.env.PAYMOB_HMAC_SECRET).update(value).digest('hex');
  const a = Buffer.from(signature, 'utf8');
  const b = Buffer.from(String(received), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function createApp(options = {}) {
  const db = options.db || getDb();
  const authConfig = options.authConfig || getAuthConfig();
  const paymentConfig = options.paymentConfig || getPaymentConfig();
  const mailService = options.mailService || createMailService();
  const authMiddleware = createAuthMiddleware(db, authConfig);
  const sandboxSecret = process.env.SANDBOX_HMAC_SECRET || crypto.randomBytes(32).toString('hex');
  const app = express();
  const uploadProofMiddleware = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: paymentConfig.maxProofBytes, files: 1 }
  }).single('proof');

  app.use(express.json({ limit: '256kb' }));

  // Block direct static serving of secrets, dotfiles, SQLite files, backend code, manifests, and test suites.
  app.use((req, res, next) => {
    const reqPath = String(req.path || '').toLowerCase();
    if (
      reqPath.startsWith('/.') ||
      reqPath === '/data' ||
      reqPath.startsWith('/data/') ||
      reqPath === '/src' ||
      reqPath.startsWith('/src/') ||
      reqPath === '/scripts' ||
      reqPath.startsWith('/scripts/') ||
      reqPath === '/tests' ||
      reqPath.startsWith('/tests/') ||
      reqPath.startsWith('/node_modules/') ||
      reqPath === '/server.js' ||
      reqPath === '/package.json' ||
      reqPath === '/package-lock.json' ||
      reqPath === '/readme.md' ||
      reqPath === '/start-mobile-preview.ps1'
    ) {
      return res.status(404).send('Not found');
    }
    next();
  });

  app.use(express.static(__dirname));
  app.use(
    '/api/auth',
    createAuthRouter({
      db,
      authConfig,
      middleware: authMiddleware,
      mailService,
      appBaseUrl: options.appBaseUrl || (process.env.NODE_ENV === 'production' ? process.env.APP_BASE_URL : '')
    })
  );
  app.use('/api/account', createAccountRouter({ db, middleware: authMiddleware, publicOrderView }));
  app.use('/api/admin', createAdminRouter({ db, middleware: authMiddleware, publicOrderView, paymentConfig }));

  function signSandboxToken(reference, amount) {
    return crypto.createHmac('sha256', sandboxSecret).update(`${reference}:${amount}`).digest('hex');
  }

  function verifySandboxToken(reference, amount, token) {
    if (!token) return false;
    const expected = Buffer.from(signSandboxToken(reference, amount), 'utf8');
    const actual = Buffer.from(String(token), 'utf8');
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  }

  app.get('/api/payments/config', (_, res) => {
    res.json({
      mode: 'manual',
      currency: config.pricing.currency,
      pricing: config.pricing,
      ...publicPaymentConfigView(paymentConfig)
    });
  });

  function handleOrderCreation(req, res, { defaultMethod = null, successStatus = 201 } = {}) {
    try {
      const { cart, customer = {}, paymentMethod, idempotencyKey } = req.body || {};
      const idemKey = clean(idempotencyKey);
      const method = normalizePaymentMethod(paymentMethod, defaultMethod);

      if (!method) {
        return res.status(400).json({
          message: 'Please select a supported payment method: Cash on Delivery, InstaPay Transfer, or Mobile Wallet.'
        });
      }

      if (method === 'INSTAPAY' && !paymentConfig.instapay.available) {
        return res.status(503).json({
          message: 'InstaPay transfer details are not configured yet. Please choose another payment method.'
        });
      }
      if (method === 'MOBILE_WALLET' && !paymentConfig.mobileWallet.available) {
        return res.status(503).json({
          message: 'Mobile Wallet transfer details are not configured yet. Please choose another payment method.'
        });
      }

      if (idemKey) {
        const existing = orderRepo.findOrderByIdempotencyKey(db, idemKey);
        if (existing) {
          if (existing.userId && (!req.user || req.user.id !== existing.userId)) {
            return res.status(403).json({ message: 'You are not authorized to access this checkout session.' });
          }

          if (existing.paymentMethod === 'COD') {
            const whatsappFollowup = createWhatsappFollowup(db, existing.reference, paymentConfig);
            return res.json({
              duplicatePrevented: true,
              mode: existing.mode,
              reference: existing.reference,
              proofUploadRequired: false,
              order: publicOrderView(existing),
              whatsappFollowup
            });
          }

          if (existing.proofStatus === 'SUBMITTED' || existing.proofStatus === 'APPROVED') {
            const whatsappFollowup = createWhatsappFollowup(db, existing.reference, paymentConfig);
            return res.json({
              duplicatePrevented: true,
              mode: existing.mode,
              reference: existing.reference,
              proofUploadRequired: false,
              order: publicOrderView(existing),
              whatsappFollowup
            });
          }

          // Re-issue upload token on retry without creating a duplicate order row.
          const freshUploadToken = generateOpaqueToken(32);
          const refreshed = orderRepo.saveOrder(db, {
            ...existing,
            uploadTokenHash: hashToken(freshUploadToken),
            updatedAt: new Date().toISOString()
          });
          return res.json({
            duplicatePrevented: true,
            mode: refreshed.mode,
            reference: refreshed.reference,
            proofUploadRequired: true,
            uploadToken: freshUploadToken,
            order: publicOrderView(refreshed)
          });
        }
      }

      const pricingSummary = validateAndPriceCart(cart);
      const firstName = clean(customer.firstName);
      const lastName = clean(customer.lastName);
      const email = clean(customer.email);
      const phone = normalizeEgyptPhone(customer.phone);
      const governorate = clean(customer.governorate);
      const city = clean(customer.city);
      const address = clean(customer.address);
      const notes = clean(customer.notes);

      if (!firstName || !lastName) throw new Error('Please enter your first and last name.');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Please enter a valid email address.');
      if (!phone) throw new Error('Please enter a valid Egyptian mobile number (e.g. 010XXXXXXXX).');
      if (!config.governorates.includes(governorate)) throw new Error('Please select your Egyptian governorate.');
      if (!city) throw new Error('Please enter your city or district.');
      if (address.length < 6) throw new Error('Please enter your full street delivery address.');

      const reference = `ORD-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
      const now = new Date().toISOString();
      const isCod = method === 'COD';
      const uploadToken = isCod ? null : generateOpaqueToken(32);

      const saved = runInTransaction(db, () => {
        const orderRecord = orderRepo.saveOrder(db, {
          reference,
          userId: req.user?.id || null,
          idempotencyKey: idemKey || null,
          status: 'pending',
          verified: false,
          mode: isCod ? 'cod' : 'manual_transfer',
          paymentMethod: method,
          paymentStatus: 'UNPAID',
          orderStatus: isCod ? 'PENDING_CONFIRMATION' : 'AWAITING_PAYMENT_PROOF',
          proofStatus: isCod ? 'NOT_REQUIRED' : 'REQUIRED',
          uploadTokenHash: uploadToken ? hashToken(uploadToken) : null,
          items: pricingSummary.items,
          pricing: {
            originalSubtotal: pricingSummary.originalSubtotal,
            discountPercent: config.pricing.discountPercent,
            discountAmount: pricingSummary.discountAmount,
            subtotal: pricingSummary.subtotal,
            deliveryFee: pricingSummary.deliveryFee,
            total: pricingSummary.total
          },
          customer: {
            firstName,
            lastName,
            email,
            phone,
            governorate,
            city,
            address,
            notes
          },
          createdAt: now,
          updatedAt: now
        });

        const whatsappFollowup = isCod ? createWhatsappFollowup(db, reference, paymentConfig) : null;
        return { orderRecord, whatsappFollowup };
      });

      return res.status(successStatus).json({
        mode: saved.orderRecord.mode,
        reference: saved.orderRecord.reference,
        proofUploadRequired: !isCod,
        uploadToken: uploadToken || undefined,
        order: publicOrderView(saved.orderRecord),
        whatsappFollowup: saved.whatsappFollowup || undefined
      });
    } catch (error) {
      return res.status(400).json({ message: error.message || 'Unable to place your order.' });
    }
  }

  app.post('/api/orders', authMiddleware.optionalAuth, (req, res) => {
    return handleOrderCreation(req, res);
  });

  app.post('/api/orders/:reference/proof', authMiddleware.optionalAuth, (req, res) => {
    uploadProofMiddleware(req, res, uploadErr => {
      if (uploadErr) {
        if (uploadErr.code === 'LIMIT_FILE_SIZE') {
          const maxMb = Math.round((paymentConfig.maxProofBytes / (1024 * 1024)) * 10) / 10;
          return res.status(413).json({ message: `Screenshot file exceeds the ${maxMb} MB maximum size limit.` });
        }
        return res.status(400).json({ message: uploadErr.message || 'Unable to process uploaded file.' });
      }

      const reference = clean(req.params.reference);
      const order = orderRepo.findOrderByReference(db, reference);
      if (!order) {
        return res.status(404).json({ message: 'Order reference was not found.' });
      }

      if (order.paymentMethod === 'COD') {
        return res.status(400).json({ message: 'Payment proof is not required for Cash on Delivery orders.' });
      }

      if (order.proofStatus === 'APPROVED' || order.paymentStatus === 'PAID') {
        return res.status(400).json({ message: 'Payment for this order has already been verified.' });
      }

      // Authorize via authenticated owner match OR order-bound upload token.
      const providedToken = clean(req.headers['x-upload-token'] || req.body?.uploadToken);
      const ownerAuthorized = Boolean(req.user && order.userId && req.user.id === order.userId);
      const tokenAuthorized = Boolean(
        providedToken && order.uploadTokenHash && timingSafeHexEqual(hashToken(providedToken), order.uploadTokenHash)
      );

      if (!ownerAuthorized && !tokenAuthorized) {
        return res.status(403).json({ message: 'You are not authorized to attach payment proof to this order.' });
      }

      let stored = null;
      try {
        stored = storeProofBuffer(paymentConfig, req.file);
        const nowIso = new Date().toISOString();

        const result = runInTransaction(db, () => {
          const updatedOrder = orderRepo.saveOrder(db, {
            ...order,
            status: 'pending',
            verified: false,
            paymentStatus: 'PENDING_VERIFICATION',
            orderStatus: 'PENDING_VERIFICATION',
            proofStatus: 'SUBMITTED',
            proofFileKey: stored.fileKey,
            proofMimeType: stored.mime,
            proofSizeBytes: stored.size,
            proofSubmittedAt: nowIso,
            verifiedByUserId: null,
            verifiedAt: null,
            verificationNote: null,
            failureReason: null,
            updatedAt: nowIso
          });

          const whatsappFollowup = createWhatsappFollowup(db, updatedOrder.reference, paymentConfig);
          return { updatedOrder, whatsappFollowup };
        });

        return res.json({
          order: publicOrderView(result.updatedOrder),
          whatsappFollowup: result.whatsappFollowup
        });
      } catch (error) {
        if (stored?.fileKey) {
          deleteProofFile(paymentConfig, stored.fileKey);
        }
        return res.status(error.status || 400).json({
          message: error.message || 'Unable to store payment proof.'
        });
      }
    });
  });

  app.get('/api/whatsapp/follow-up/:token', (req, res) => {
    const result = resolveWhatsappFollowup(db, req.params.token, paymentConfig);
    if (result.status === 'ok') {
      return res.redirect(302, result.destinationUrl);
    }

    const statusMap = {
      invalid: { code: 404, title: 'Follow-up Link Unavailable' },
      expired: { code: 410, title: 'Follow-up Link Expired' },
      unconfigured: { code: 503, title: 'WhatsApp Support Pending Configuration' }
    };
    const meta = statusMap[result.status] || { code: 400, title: 'Follow-up Link Unavailable' };

    if (String(req.headers.accept || '').includes('application/json')) {
      return res.status(meta.code).json({
        status: result.status,
        orderReference: result.orderReference || null,
        message: result.message
      });
    }

    return res.status(meta.code).send(
      renderWhatsappFallbackHtml({
        statusCode: meta.code,
        title: meta.title,
        message: result.message,
        orderReference: result.orderReference
      })
    );
  });

  app.post('/api/payments/intention', authMiddleware.optionalAuth, (req, res) => {
    return handleOrderCreation(req, res, { defaultMethod: 'COD', successStatus: 200 });
  });

// Backend-verified Paymob Sandbox test callback (never used when live Paymob is configured)
app.post('/api/payments/sandbox-verify', (req, res) => {
  try {
    if (!sandboxAllowed()) {
      return res.status(403).json({ message: 'Sandbox verification is disabled in live mode.' });
    }
    const { reference, sandboxToken, outcome = 'success', failureReason } = req.body || {};
    const order = orderRepo.findOrderByReference(db, clean(reference));
    if (!order) {
      return res.status(404).json({ message: 'Order reference was not found.' });
    }
    if (!verifySandboxToken(order.reference, order.pricing.total, sandboxToken)) {
      return res.status(401).json({ message: 'Invalid transaction verification signature.' });
    }
    if (order.status === 'successful') {
      return res.json({ verified: true, duplicatePrevented: true, order: publicOrderView(order) });
    }

    const isSuccess = outcome === 'success';
    const updated = orderRepo.saveOrder(db, {
      ...order,
      status: isSuccess ? 'successful' : 'failed',
      verified: isSuccess,
      transactionId: `PMB-SBX-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      failureReason: isSuccess
        ? null
        : clean(failureReason) ||
          (order.paymentMethod === 'wallet'
            ? 'Mobile wallet authorization was declined or expired in sandbox test.'
            : 'Card payment was declined by issuing bank in sandbox test.'),
      updatedAt: new Date().toISOString()
    });
    res.json({ verified: true, order: publicOrderView(updated) });
  } catch (error) {
    res.status(400).json({ message: error.message || 'Unable to verify sandbox transaction.' });
  }
});

app.post('/api/payments/webhook', (req, res) => {
  try {
    const signature = req.query.hmac || req.headers['x-paymob-hmac'];
    if (!verifyPaymobHmac(req.body, signature)) {
      return res.status(401).send('Invalid signature');
    }
    const transaction = req.body.obj || req.body;
    const reference =
      transaction.order?.merchant_order_id ||
      transaction.order?.special_reference ||
      transaction.special_reference;

    const existing =
      (reference && orderRepo.findOrderByReference(db, reference)) ||
      orderRepo.findOrderByPaymobOrderId(db, transaction.order?.id);

    if (existing) {
      const isSuccess = Boolean(transaction.success) && !transaction.pending;
      const status = isSuccess ? 'successful' : transaction.pending ? 'pending' : 'failed';
      orderRepo.saveOrder(db, {
        ...existing,
        status,
        verified: isSuccess,
        transactionId: transaction.id ? `PMB-${transaction.id}` : existing.transactionId,
        failureReason: status === 'failed' ? clean(transaction.data?.message || 'Transaction declined by Paymob.') : null,
        updatedAt: new Date().toISOString()
      });
    }
    res.status(200).send('OK');
  } catch {
    res.status(400).send('Invalid callback');
  }
});

app.get('/api/orders/:reference', (req, res) => {
  const order = orderRepo.findOrderByReference(db, clean(req.params.reference));
  if (!order) return res.status(404).json({ status: 'unknown' });
  res.json(publicOrderView(order));
});

app.get('/', (_, res) => res.redirect('/creative/'));

  return app;
}

if (require.main === module) {
  const app = createApp();
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => console.log(`DVTCH Storefront running at http://localhost:${PORT}`));
}

module.exports = { createApp, publicOrderView };
