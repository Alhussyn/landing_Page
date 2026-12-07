const path = require('path');

const PLACEHOLDER_MARKER = 'REPLACE_WITH_REAL';

function cleanVal(raw, fallback) {
  const text = String(raw ?? '').trim();
  return text || fallback;
}

function isPlaceholder(value) {
  const text = String(value ?? '').trim();
  return !text || text.toUpperCase().includes(PLACEHOLDER_MARKER);
}

function parsePositiveInt(raw, fallback) {
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Normalizes WhatsApp international number into digits-only format for https://wa.me/<digits>.
 */
function sanitizeWhatsappDigits(raw) {
  if (isPlaceholder(raw)) return null;
  let digits = String(raw || '').replace(/[^\d]/g, '');
  if (!digits) return null;
  // Convert Egyptian local 01XXXXXXXXX into international 201XXXXXXXXX when needed.
  if (/^01[0125]\d{8}$/.test(digits)) {
    digits = `2${digits}`;
  }
  if (digits.length < 10 || digits.length > 15) return null;
  return digits;
}

/**
 * Loads checkout transfer destinations, proof upload limits, and WhatsApp Business config from env.
 */
function getPaymentConfig(env = process.env) {
  const isProduction = env.NODE_ENV === 'production';

  const instapayRecipientName = cleanVal(
    env.INSTAPAY_RECIPIENT_NAME,
    'REPLACE_WITH_REAL_INSTAPAY_RECIPIENT'
  );
  const instapayDestination = cleanVal(
    env.INSTAPAY_TRANSFER_DESTINATION,
    'REPLACE_WITH_REAL_INSTAPAY_DESTINATION'
  );

  const walletRecipientName = cleanVal(
    env.MOBILE_WALLET_RECIPIENT_NAME,
    'REPLACE_WITH_REAL_MOBILE_WALLET_RECIPIENT'
  );
  const walletNumber = cleanVal(
    env.MOBILE_WALLET_NUMBER,
    'REPLACE_WITH_REAL_MOBILE_WALLET_NUMBER'
  );

  const whatsappRaw = cleanVal(env.WHATSAPP_BUSINESS_NUMBER, 'REPLACE_WITH_REAL_WHATSAPP_NUMBER');
  const whatsappDigits = sanitizeWhatsappDigits(whatsappRaw);

  const instapayConfigured = !isPlaceholder(instapayRecipientName) && !isPlaceholder(instapayDestination);
  const walletConfigured = !isPlaceholder(walletRecipientName) && !isPlaceholder(walletNumber);
  const whatsappConfigured = Boolean(whatsappDigits);

  const maxProofBytes = parsePositiveInt(env.MAX_PROOF_UPLOAD_BYTES, 5 * 1024 * 1024);
  const whatsappTtlHours = parsePositiveInt(env.WHATSAPP_TOKEN_TTL_HOURS, 24);
  const proofStorageDir = env.PROOF_STORAGE_DIR
    ? path.resolve(env.PROOF_STORAGE_DIR)
    : path.resolve(__dirname, '../../data/private-proofs');

  return {
    isProduction,
    maxProofBytes,
    whatsappTtlHours,
    proofStorageDir,
    instapay: {
      recipientName: instapayRecipientName,
      destination: instapayDestination,
      configured: instapayConfigured,
      available: !isProduction || instapayConfigured
    },
    mobileWallet: {
      recipientName: walletRecipientName,
      number: walletNumber,
      configured: walletConfigured,
      available: !isProduction || walletConfigured
    },
    whatsapp: {
      configured: whatsappConfigured,
      businessNumber: whatsappDigits
    }
  };
}

/**
 * Public-safe payment destination payload returned to the checkout frontend via /api/payments/config.
 */
function publicPaymentConfigView(cfg) {
  return {
    isProduction: cfg.isProduction,
    maxProofBytes: cfg.maxProofBytes,
    instapay: {
      recipientName: cfg.instapay.recipientName,
      destination: cfg.instapay.destination,
      configured: cfg.instapay.configured,
      available: cfg.instapay.available
    },
    mobileWallet: {
      recipientName: cfg.mobileWallet.recipientName,
      number: cfg.mobileWallet.number,
      configured: cfg.mobileWallet.configured,
      available: cfg.mobileWallet.available
    },
    whatsapp: {
      configured: cfg.whatsapp.configured
    }
  };
}

module.exports = {
  getPaymentConfig,
  publicPaymentConfigView,
  sanitizeWhatsappDigits,
  isPlaceholder
};
