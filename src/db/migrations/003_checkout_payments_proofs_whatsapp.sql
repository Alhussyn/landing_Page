-- 003_checkout_payments_proofs_whatsapp.sql
-- Extends orders for COD, InstaPay, Mobile Wallet, private proof uploads, admin verification,
-- and adds temporary WhatsApp Business follow-up tokens.

ALTER TABLE orders ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'UNPAID';
ALTER TABLE orders ADD COLUMN order_status TEXT NOT NULL DEFAULT 'PENDING_CONFIRMATION';
ALTER TABLE orders ADD COLUMN proof_status TEXT NOT NULL DEFAULT 'NOT_REQUIRED';
ALTER TABLE orders ADD COLUMN proof_file_key TEXT;
ALTER TABLE orders ADD COLUMN proof_mime_type TEXT;
ALTER TABLE orders ADD COLUMN proof_size_bytes INTEGER;
ALTER TABLE orders ADD COLUMN proof_submitted_at TEXT;
ALTER TABLE orders ADD COLUMN upload_token_hash TEXT;
ALTER TABLE orders ADD COLUMN verified_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE orders ADD COLUMN verified_at TEXT;
ALTER TABLE orders ADD COLUMN verification_note TEXT;

UPDATE orders
SET
  payment_status = CASE WHEN verified = 1 THEN 'PAID' ELSE 'UNPAID' END,
  order_status = CASE WHEN verified = 1 THEN 'CONFIRMED' ELSE 'PENDING_CONFIRMATION' END,
  proof_status = 'NOT_REQUIRED';

CREATE INDEX IF NOT EXISTS idx_orders_payment_status ON orders(payment_status);
CREATE INDEX IF NOT EXISTS idx_orders_proof_status ON orders(proof_status);

CREATE TABLE IF NOT EXISTS whatsapp_followups (
  id TEXT PRIMARY KEY,
  order_reference TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (order_reference) REFERENCES orders(reference) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_followups_order_ref ON whatsapp_followups(order_reference);
CREATE INDEX IF NOT EXISTS idx_whatsapp_followups_expires_at ON whatsapp_followups(expires_at);
