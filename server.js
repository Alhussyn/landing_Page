require('dotenv').config();
const crypto = require('crypto');
const express = require('express');
const path = require('path');
const config = require('./config/store-config');

const app = express();
const orders = new Map();
const idempotencyIndex = new Map();
const sandboxSecret = process.env.SANDBOX_HMAC_SECRET || crypto.randomBytes(32).toString('hex');

const requiredPaymob = [
  'PAYMOB_SECRET_KEY',
  'PAYMOB_PUBLIC_KEY',
  'PAYMOB_CARD_INTEGRATION_ID',
  'PAYMOB_WALLET_INTEGRATION_ID',
  'PAYMOB_HMAC_SECRET',
  'APP_BASE_URL'
];

app.use(express.json());
app.use(express.static(__dirname));

const clean = value => String(value ?? '').trim();
const toInt = value => Number.parseInt(value, 10);

function paymobConfigured() {
  return requiredPaymob.every(key => process.env[key] && !process.env[key].includes('replace_me'));
}

function sandboxAllowed() {
  return !paymobConfigured() && process.env.NODE_ENV !== 'production';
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

function signSandboxToken(reference, amount) {
  return crypto.createHmac('sha256', sandboxSecret).update(`${reference}:${amount}`).digest('hex');
}

function verifySandboxToken(reference, amount, token) {
  if (!token) return false;
  const expected = Buffer.from(signSandboxToken(reference, amount), 'utf8');
  const actual = Buffer.from(String(token), 'utf8');
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function publicOrderView(order) {
  return {
    reference: order.reference,
    status: order.status,
    verified: order.verified,
    mode: order.mode,
    paymentMethod: order.paymentMethod,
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

app.get('/api/payments/config', (_, res) => {
  res.json({
    mode: paymobConfigured() ? 'paymob' : sandboxAllowed() ? 'sandbox' : 'unconfigured',
    currency: config.pricing.currency,
    pricing: config.pricing
  });
});

app.post('/api/payments/intention', async (req, res) => {
  try {
    const { cart, customer = {}, paymentMethod = 'card', idempotencyKey } = req.body || {};
    const idemKey = clean(idempotencyKey);

    if (idemKey && idempotencyIndex.has(idemKey)) {
      const existingRef = idempotencyIndex.get(idemKey);
      const existing = orders.get(existingRef);
      if (existing && existing.status !== 'failed') {
        return res.json({
          duplicatePrevented: true,
          mode: existing.mode,
          reference: existing.reference,
          checkoutUrl: existing.checkoutUrl || null,
          sandboxToken: existing.mode === 'sandbox' ? signSandboxToken(existing.reference, existing.pricing.total) : null,
          order: publicOrderView(existing)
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
    const method = paymentMethod === 'wallet' ? 'wallet' : 'card';
    const walletPhone = method === 'wallet' ? normalizeEgyptPhone(customer.walletPhone || customer.phone) : null;

    if (!firstName || !lastName) throw new Error('Please enter your first and last name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Please enter a valid email address.');
    if (!phone) throw new Error('Please enter a valid Egyptian mobile number (e.g. 010XXXXXXXX).');
    if (!config.governorates.includes(governorate)) throw new Error('Please select your Egyptian governorate.');
    if (!city) throw new Error('Please enter your city or district.');
    if (address.length < 6) throw new Error('Please enter your full street delivery address.');
    if (method === 'wallet' && !walletPhone) {
      throw new Error('Please enter a valid Egyptian mobile wallet number.');
    }

    const reference = `ORD-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const now = new Date().toISOString();

    const baseOrder = {
      reference,
      status: 'pending',
      verified: false,
      mode: paymobConfigured() ? 'paymob' : 'sandbox',
      paymentMethod: method,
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
        walletPhone,
        governorate,
        city,
        address,
        notes
      },
      createdAt: now,
      updatedAt: now
    };

    if (!paymobConfigured()) {
      if (!sandboxAllowed()) {
        return res.status(503).json({
          message: 'Payment gateway is not configured. Please add Paymob credentials to .env.'
        });
      }
      // Sandbox mode still enforces backend verification before an order can become successful.
      orders.set(reference, baseOrder);
      if (idemKey) idempotencyIndex.set(idemKey, reference);
      return res.json({
        mode: 'sandbox',
        reference,
        sandboxToken: signSandboxToken(reference, baseOrder.pricing.total),
        order: publicOrderView(baseOrder)
      });
    }

    const integrationId =
      method === 'wallet'
        ? toInt(process.env.PAYMOB_WALLET_INTEGRATION_ID)
        : toInt(process.env.PAYMOB_CARD_INTEGRATION_ID);

    if (!integrationId) {
      throw new Error(`Paymob ${method} integration ID is not configured.`);
    }

    const paymobItems = [
      ...pricingSummary.items.map(item => ({
        name: `${item.name} (${item.color} / ${item.size})`,
        amount: item.unitPrice * 100,
        description: `Color: ${item.displayName}, Size: ${item.size}`,
        quantity: item.quantity
      })),
      {
        name: 'Nationwide Egypt Delivery',
        amount: pricingSummary.deliveryFee * 100,
        description: `Flat-rate shipping to ${governorate}`,
        quantity: 1
      }
    ];

    const response = await fetch('https://accept.paymob.com/v1/intention/', {
      method: 'POST',
      headers: {
        Authorization: `Token ${process.env.PAYMOB_SECRET_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        amount: pricingSummary.total * 100,
        currency: 'EGP',
        payment_methods: [integrationId],
        items: paymobItems,
        billing_data: {
          apartment: 'NA',
          first_name: firstName,
          last_name: lastName,
          street: address,
          building: 'NA',
          phone_number: method === 'wallet' ? walletPhone : phone,
          city,
          country: 'EG',
          email,
          floor: 'NA',
          state: governorate
        },
        special_reference: reference,
        expiration: 3600,
        notification_url: `${process.env.APP_BASE_URL}/api/payments/webhook`,
        redirection_url: `${process.env.APP_BASE_URL}/payment-result.html?ref=${encodeURIComponent(reference)}`
      })
    });

    const intention = await response.json();
    if (!response.ok || !intention.client_secret) {
      throw new Error(intention.detail || intention.message || 'Paymob could not initiate the payment session.');
    }

    const checkoutUrl = `https://accept.paymob.com/unifiedcheckout/?publicKey=${encodeURIComponent(process.env.PAYMOB_PUBLIC_KEY)}&clientSecret=${encodeURIComponent(intention.client_secret)}`;
    const stored = { ...baseOrder, paymobOrderId: intention.id || intention.order_id || null, checkoutUrl };
    orders.set(reference, stored);
    if (idemKey) idempotencyIndex.set(idemKey, reference);

    res.json({
      mode: 'paymob',
      reference,
      checkoutUrl,
      order: publicOrderView(stored)
    });
  } catch (error) {
    res.status(400).json({ message: error.message || 'Unable to initiate payment.' });
  }
});

// Backend-verified Paymob Sandbox test callback (never used when live Paymob is configured)
app.post('/api/payments/sandbox-verify', (req, res) => {
  try {
    if (!sandboxAllowed()) {
      return res.status(403).json({ message: 'Sandbox verification is disabled in live mode.' });
    }
    const { reference, sandboxToken, outcome = 'success', failureReason } = req.body || {};
    const order = orders.get(clean(reference));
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
    const updated = {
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
    };
    orders.set(order.reference, updated);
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

    const matchedRef =
      reference && orders.has(reference)
        ? reference
        : [...orders.entries()].find(([, ord]) => String(ord.paymobOrderId) === String(transaction.order?.id))?.[0];

    if (matchedRef) {
      const existing = orders.get(matchedRef);
      const isSuccess = Boolean(transaction.success) && !transaction.pending;
      const status = isSuccess ? 'successful' : transaction.pending ? 'pending' : 'failed';
      orders.set(matchedRef, {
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
  const order = orders.get(clean(req.params.reference));
  if (!order) return res.status(404).json({ status: 'unknown' });
  res.json(publicOrderView(order));
});

app.get('/', (_, res) => res.redirect('/creative/'));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`DVTCH Storefront running at http://localhost:${PORT}`));
