require('dotenv').config();
const crypto = require('crypto');
const express = require('express');
const path = require('path');
const app = express();
const orders = new Map();
const catalog = {
  'voltage-blazer': 2190, 'signal-top': 790, 'orbit-pant': 1290,
  'fold-4': 450, 'loop-2': 480, 'signal-7': 425
};
const required = ['PAYMOB_SECRET_KEY', 'PAYMOB_PUBLIC_KEY', 'PAYMOB_CARD_INTEGRATION_ID', 'PAYMOB_WALLET_INTEGRATION_ID', 'PAYMOB_HMAC_SECRET', 'APP_BASE_URL'];

app.use(express.json());
app.use(express.static(__dirname));
const clean = value => String(value || '').trim();
const number = value => Number.parseInt(value, 10);
function orderAmount(cart) {
  if (!Array.isArray(cart) || !cart.length) throw new Error('Your bag is empty.');
  return cart.reduce((sum, item) => {
    const price = catalog[item.id], quantity = number(item.quantity);
    if (!price || !Number.isInteger(quantity) || quantity < 1 || quantity > 10) throw new Error('One of the selected products is invalid.');
    return sum + price * quantity;
  }, 0);
}
function configured() { return required.every(key => process.env[key] && !process.env[key].includes('replace_me')); }
function verifyPaymobHmac(payload, received) {
  // Paymob signs a prescribed, ordered list of transaction values. Keep this list aligned with the dashboard callback type.
  const fields = ['amount_cents', 'created_at', 'currency', 'error_occured', 'has_parent_transaction', 'id', 'integration_id', 'is_3d_secure', 'is_auth', 'is_capture', 'is_refunded', 'is_standalone_payment', 'is_voided', 'order.id', 'owner', 'pending', 'source_data.pan', 'source_data.sub_type', 'source_data.type', 'success'];
  const value = fields.map(field => field.split('.').reduce((object, key) => object?.[key], payload) ?? '').join('');
  const signature = crypto.createHmac('sha512', process.env.PAYMOB_HMAC_SECRET).update(value).digest('hex');
  return received && crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(received));
}
app.post('/api/payments/intention', async (req, res) => {
  try {
    const { cart, customer = {} } = req.body;
    const amount = orderAmount(cart), firstName = clean(customer.firstName), lastName = clean(customer.lastName), email = clean(customer.email), phone = clean(customer.phone), address = clean(customer.address);
    if (!firstName || !lastName || !email || !phone || !address) throw new Error('Please complete your delivery details.');
    const reference = `ORD-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
    // Local demo mode deliberately skips Paymob. Never enable this in production.
    if (!configured() && process.env.DEMO_PAYMENT_MODE === 'true') {
      orders.set(reference, { reference, amount, status: 'successful', demo: true });
      return res.json({ reference, demo: true });
    }
    if (!configured()) return res.status(503).json({ message: 'Payments are not configured yet. Add Paymob test credentials to .env.' });
    const integrations = [number(process.env.PAYMOB_CARD_INTEGRATION_ID), number(process.env.PAYMOB_WALLET_INTEGRATION_ID)].filter(Boolean);
    const response = await fetch('https://accept.paymob.com/v1/intention/', {
      method: 'POST', headers: { Authorization: `Token ${process.env.PAYMOB_SECRET_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: amount * 100, currency: 'EGP', payment_methods: integrations, items: cart.map(item => ({ name: item.name, amount: catalog[item.id] * 100, description: `${item.color} / ${item.size}`, quantity: item.quantity })), billing_data: { apartment: 'NA', first_name: firstName, last_name: lastName, street: address, building: 'NA', phone_number: phone, city: 'Cairo', country: 'EG', email, floor: 'NA', state: 'Cairo' }, special_reference: reference, expiration: 3600, notification_url: `${process.env.APP_BASE_URL}/api/payments/webhook`, redirection_url: `${process.env.APP_BASE_URL}/payment-result.html?ref=${encodeURIComponent(reference)}` })
    });
    const intention = await response.json();
    if (!response.ok || !intention.client_secret) throw new Error(intention.detail || intention.message || 'Paymob could not create a payment session.');
    orders.set(reference, { reference, amount, status: 'pending', paymobOrderId: intention.id || intention.order_id });
    // Unified Checkout keeps card details off this application; Paymob hosts the secure entry form.
    const checkoutUrl = `https://accept.paymob.com/unifiedcheckout/?publicKey=${encodeURIComponent(process.env.PAYMOB_PUBLIC_KEY)}&clientSecret=${encodeURIComponent(intention.client_secret)}`;
    res.json({ reference, checkoutUrl });
  } catch (error) { res.status(400).json({ message: error.message || 'Unable to start payment.' }); }
});
app.post('/api/payments/webhook', (req, res) => {
  try {
    const signature = req.query.hmac || req.headers['x-paymob-hmac'];
    if (!verifyPaymobHmac(req.body, signature)) return res.status(401).send('Invalid signature');
    const transaction = req.body.obj || req.body;
    const reference = transaction.order?.merchant_order_id || transaction.order?.special_reference || transaction.special_reference;
    const matched = reference && orders.has(reference) ? reference : [...orders.entries()].find(([, order]) => String(order.paymobOrderId) === String(transaction.order?.id))?.[0];
    if (matched) orders.set(matched, { ...orders.get(matched), status: transaction.success && !transaction.pending ? 'successful' : transaction.pending ? 'pending' : 'failed', transactionId: transaction.id });
    res.status(200).send('OK');
  } catch { res.status(400).send('Invalid callback'); }
});
app.get('/api/orders/:reference', (req, res) => res.json(orders.get(req.params.reference) || { status: 'unknown' }));
app.get('/', (_, res) => res.redirect('/modern/'));
app.listen(process.env.PORT || 3000, () => console.log(`Store running at http://localhost:${process.env.PORT || 3000}`));
