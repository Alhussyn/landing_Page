/**
 * Deserializes a stored order row into the application's order object shape.
 */
function hydrateOrder(row) {
  if (!row) return null;
  return {
    reference: row.reference,
    userId: row.user_id || null,
    idempotencyKey: row.idempotency_key || null,
    status: row.status,
    verified: Boolean(row.verified),
    mode: row.mode,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status || (row.verified ? 'PAID' : 'UNPAID'),
    orderStatus: row.order_status || (row.verified ? 'CONFIRMED' : 'PENDING_CONFIRMATION'),
    proofStatus: row.proof_status || 'NOT_REQUIRED',
    proofFileKey: row.proof_file_key || null,
    proofMimeType: row.proof_mime_type || null,
    proofSizeBytes: row.proof_size_bytes || null,
    proofSubmittedAt: row.proof_submitted_at || null,
    uploadTokenHash: row.upload_token_hash || null,
    verifiedByUserId: row.verified_by_user_id || null,
    verifiedAt: row.verified_at || null,
    verificationNote: row.verification_note || null,
    paymobOrderId: row.paymob_order_id || null,
    checkoutUrl: row.checkout_url || null,
    transactionId: row.transaction_id || null,
    failureReason: row.failure_reason || null,
    items: JSON.parse(row.items_json),
    pricing: JSON.parse(row.pricing_json),
    customer: JSON.parse(row.customer_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

/**
 * Saves or updates an order in SQLite.
 */
function saveOrder(db, order) {
  db.prepare(
    `INSERT INTO orders (
      reference, user_id, idempotency_key, status, verified, mode, payment_method,
      payment_status, order_status, proof_status, proof_file_key, proof_mime_type,
      proof_size_bytes, proof_submitted_at, upload_token_hash, verified_by_user_id,
      verified_at, verification_note,
      paymob_order_id, checkout_url, transaction_id, failure_reason,
      items_json, pricing_json, customer_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(reference) DO UPDATE SET
      status = excluded.status,
      verified = excluded.verified,
      payment_status = excluded.payment_status,
      order_status = excluded.order_status,
      proof_status = excluded.proof_status,
      proof_file_key = COALESCE(excluded.proof_file_key, orders.proof_file_key),
      proof_mime_type = COALESCE(excluded.proof_mime_type, orders.proof_mime_type),
      proof_size_bytes = COALESCE(excluded.proof_size_bytes, orders.proof_size_bytes),
      proof_submitted_at = COALESCE(excluded.proof_submitted_at, orders.proof_submitted_at),
      upload_token_hash = COALESCE(excluded.upload_token_hash, orders.upload_token_hash),
      verified_by_user_id = excluded.verified_by_user_id,
      verified_at = excluded.verified_at,
      verification_note = excluded.verification_note,
      paymob_order_id = COALESCE(excluded.paymob_order_id, orders.paymob_order_id),
      checkout_url = COALESCE(excluded.checkout_url, orders.checkout_url),
      transaction_id = COALESCE(excluded.transaction_id, orders.transaction_id),
      failure_reason = excluded.failure_reason,
      updated_at = excluded.updated_at`
  ).run(
    order.reference,
    order.userId || null,
    order.idempotencyKey || null,
    order.status,
    order.verified ? 1 : 0,
    order.mode,
    order.paymentMethod,
    order.paymentStatus || 'UNPAID',
    order.orderStatus || 'PENDING_CONFIRMATION',
    order.proofStatus || 'NOT_REQUIRED',
    order.proofFileKey || null,
    order.proofMimeType || null,
    order.proofSizeBytes || null,
    order.proofSubmittedAt || null,
    order.uploadTokenHash || null,
    order.verifiedByUserId || null,
    order.verifiedAt || null,
    order.verificationNote || null,
    order.paymobOrderId ? String(order.paymobOrderId) : null,
    order.checkoutUrl || null,
    order.transactionId || null,
    order.failureReason || null,
    JSON.stringify(order.items),
    JSON.stringify(order.pricing),
    JSON.stringify(order.customer),
    order.createdAt,
    order.updatedAt
  );
  return findOrderByReference(db, order.reference);
}

/**
 * Finds an order by its merchant reference.
 */
function findOrderByReference(db, reference) {
  const row = db.prepare('SELECT * FROM orders WHERE reference = ?').get(reference);
  return hydrateOrder(row);
}

/**
 * Finds an order by checkout idempotency key.
 */
function findOrderByIdempotencyKey(db, idempotencyKey) {
  if (!idempotencyKey) return null;
  const row = db.prepare('SELECT * FROM orders WHERE idempotency_key = ?').get(idempotencyKey);
  return hydrateOrder(row);
}

/**
 * Finds an order by Paymob external order ID.
 */
function findOrderByPaymobOrderId(db, paymobOrderId) {
  if (!paymobOrderId) return null;
  const row = db.prepare('SELECT * FROM orders WHERE paymob_order_id = ?').get(String(paymobOrderId));
  return hydrateOrder(row);
}

/**
 * Lists orders placed by a specific authenticated user.
 */
function listOrdersByUserId(db, userId) {
  const rows = db
    .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC')
    .all(userId);
  return rows.map(hydrateOrder);
}

/**
 * Lists all orders for authorized administrators.
 */
function listAllOrders(db) {
  const rows = db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all();
  return rows.map(hydrateOrder);
}

module.exports = {
  saveOrder,
  findOrderByReference,
  findOrderByIdempotencyKey,
  findOrderByPaymobOrderId,
  listOrdersByUserId,
  listAllOrders
};
