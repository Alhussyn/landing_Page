const crypto = require('crypto');
const { generateOpaqueToken, hashToken } = require('../utils/security');

const PAYMENT_METHOD_LABELS = {
  COD: 'Cash on Delivery',
  INSTAPAY: 'InstaPay Transfer',
  MOBILE_WALLET: 'Mobile Wallet Transfer'
};

/**
 * Creates a temporary, order-bound opaque WhatsApp follow-up token stored hashed in SQLite.
 */
function createWhatsappFollowup(db, orderReference, paymentConfig) {
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawToken);
  const id = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(
    now.getTime() + paymentConfig.whatsappTtlHours * 60 * 60 * 1000
  ).toISOString();

  db.prepare(
    `INSERT INTO whatsapp_followups (id, order_reference, token_hash, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(id, orderReference, tokenHash, expiresAt, now.toISOString());

  return {
    token: rawToken,
    redirectUrl: `/api/whatsapp/follow-up/${encodeURIComponent(rawToken)}`,
    configured: Boolean(paymentConfig.whatsapp.configured),
    expiresAt
  };
}

/**
 * Builds a concise customer-facing WhatsApp Business message containing only safe order details.
 * Never includes full street addresses, passwords, tokens, or private proof paths.
 */
function buildWhatsappMessage(order) {
  const total = Number(order?.pricing?.total || 0).toLocaleString('en-US');
  const method = String(order?.paymentMethod || 'COD').toUpperCase();
  const methodLabel = PAYMENT_METHOD_LABELS[method] || method;

  if (method === 'COD') {
    return (
      `Hello DV TCH Team, I have just placed order #${order.reference} (Total: ${total} EGP) ` +
      `using Cash on Delivery and would like to follow up on my order and delivery details.`
    );
  }

  return (
    `Hello DV TCH Team, I have just placed order #${order.reference} (Total: ${total} EGP) ` +
    `via ${methodLabel}. My payment transfer screenshot has been submitted and is awaiting verification.`
  );
}

/**
 * Resolves a temporary WhatsApp follow-up token into a validated destination redirect URL.
 */
function resolveWhatsappFollowup(db, rawToken, paymentConfig) {
  const token = String(rawToken || '').trim();
  if (!token || token.length < 20) {
    return { status: 'invalid', message: 'This WhatsApp follow-up link is invalid.' };
  }

  const tokenHash = hashToken(token);
  const row = db
    .prepare(
      `SELECT wf.order_reference, wf.expires_at, o.payment_method, o.payment_status, o.pricing_json
       FROM whatsapp_followups wf
       INNER JOIN orders o ON o.reference = wf.order_reference
       WHERE wf.token_hash = ?`
    )
    .get(tokenHash);

  if (!row) {
    return { status: 'invalid', message: 'This WhatsApp follow-up link was not found.' };
  }

  if (new Date(row.expires_at).getTime() <= Date.now()) {
    return {
      status: 'expired',
      orderReference: row.order_reference,
      message: 'This temporary WhatsApp follow-up link has expired. Please contact DV TCH Customer Support with your order reference.'
    };
  }

  if (!paymentConfig.whatsapp.configured || !paymentConfig.whatsapp.businessNumber) {
    return {
      status: 'unconfigured',
      orderReference: row.order_reference,
      message: 'WhatsApp Business number is not configured yet in this environment. Please contact Customer Support directly with your order reference.'
    };
  }

  const orderSummary = {
    reference: row.order_reference,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    pricing: JSON.parse(row.pricing_json)
  };
  const message = buildWhatsappMessage(orderSummary);
  const destinationUrl = `https://wa.me/${paymentConfig.whatsapp.businessNumber}?text=${encodeURIComponent(message)}`;

  return {
    status: 'ok',
    orderReference: row.order_reference,
    destinationUrl,
    message
  };
}

module.exports = {
  PAYMENT_METHOD_LABELS,
  createWhatsappFollowup,
  buildWhatsappMessage,
  resolveWhatsappFollowup
};
