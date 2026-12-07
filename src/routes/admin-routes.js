const express = require('express');
const userRepo = require('../repositories/user-repository');
const orderRepo = require('../repositories/order-repository');
const { revokeAllUserTokens } = require('../services/token-service');
const { readProofBuffer } = require('../services/proof-storage');
const { computeDashboardMetrics, getAdminNotifications } = require('../services/admin-analytics-service');
const { runInTransaction } = require('../db/database');

const ALLOWED_ROLES = new Set(['customer', 'administrator']);

function adminOrderView(db, order, publicOrderView) {
  const base = publicOrderView(order);
  const verifier = order.verifiedByUserId ? userRepo.findPublicUserById(db, order.verifiedByUserId) : null;
  return {
    ...base,
    hasProof: Boolean(order.proofFileKey),
    proofMimeType: order.proofMimeType || null,
    proofSizeBytes: order.proofSizeBytes || null,
    verifiedBy: verifier
      ? { id: verifier.id, email: verifier.email, name: `${verifier.firstName} ${verifier.lastName}` }
      : null
  };
}

function createAdminRouter({ db, middleware, publicOrderView, paymentConfig }) {
  const router = express.Router();

  router.use(middleware.requireAuth);
  router.use(middleware.requireRole('administrator'));

  router.get('/dashboard', (req, res) => {
    try {
      const payload = computeDashboardMetrics(db, {
        range: req.query.range,
        start: req.query.start,
        end: req.query.end
      });
      res.json(payload);
    } catch (error) {
      res.status(error.status || 400).json({ message: error.message || 'Invalid dashboard filter parameters.' });
    }
  });

  router.get('/notifications', (_req, res) => {
    res.json(getAdminNotifications(db));
  });

  router.get('/users', (_req, res) => {
    const users = userRepo.listPublicUsers(db);
    res.json({ users });
  });

  router.patch('/users/:id/status', (req, res) => {
    const targetId = String(req.params.id || '').trim();
    const status = String(req.body?.status || '').trim();
    if (status !== 'active' && status !== 'disabled') {
      return res.status(400).json({ message: 'Status must be "active" or "disabled".' });
    }
    if (targetId === req.user.id && status === 'disabled') {
      return res.status(400).json({ message: 'You cannot disable your own administrator account.' });
    }

    const updated = userRepo.updateUserStatus(db, targetId, status);
    if (!updated) {
      return res.status(404).json({ message: 'User account not found.' });
    }
    if (status === 'disabled') {
      revokeAllUserTokens(db, targetId);
    }
    res.json({ user: updated });
  });

  router.patch('/users/:id/role', (req, res) => {
    const targetId = String(req.params.id || '').trim();
    const roleName = String(req.body?.role || '').trim();
    if (!ALLOWED_ROLES.has(roleName)) {
      return res.status(400).json({ message: 'Invalid role specified.' });
    }
    if (targetId === req.user.id && roleName !== 'administrator') {
      return res.status(400).json({ message: 'You cannot remove your own administrator role.' });
    }

    const target = userRepo.findPublicUserById(db, targetId);
    if (!target) {
      return res.status(404).json({ message: 'User account not found.' });
    }

    const updated = runInTransaction(db, () => {
      const roleRow = db.prepare('SELECT id FROM roles WHERE name = ?').get(roleName);
      if (!roleRow) throw new Error(`Role "${roleName}" not found.`);
      db.prepare('DELETE FROM user_roles WHERE user_id = ?').run(targetId);
      db.prepare('INSERT INTO user_roles (user_id, role_id, assigned_at) VALUES (?, ?, ?)').run(
        targetId,
        roleRow.id,
        new Date().toISOString()
      );
      db.prepare('UPDATE users SET updated_at = ? WHERE id = ?').run(new Date().toISOString(), targetId);
      return userRepo.findPublicUserById(db, targetId);
    });

    res.json({ user: updated });
  });

  router.get('/orders', (_req, res) => {
    const orders = orderRepo.listAllOrders(db).map(order => adminOrderView(db, order, publicOrderView));
    res.json({ orders });
  });

  router.get('/orders/:reference/proof', (req, res) => {
    const order = orderRepo.findOrderByReference(db, String(req.params.reference || '').trim());
    if (!order || !order.proofFileKey) {
      return res.status(404).json({ message: 'No payment proof was submitted for this order.' });
    }

    const buffer = readProofBuffer(paymentConfig, order.proofFileKey);
    if (!buffer) {
      return res.status(404).json({ message: 'Payment proof file could not be located.' });
    }

    res.setHeader('Content-Type', order.proofMimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  });

  router.post('/orders/:reference/verify', (req, res) => {
    const reference = String(req.params.reference || '').trim();
    const decision = String(req.body?.decision || '').trim().toLowerCase();
    const note = String(req.body?.note || '').trim().slice(0, 500);

    if (decision !== 'approve' && decision !== 'reject') {
      return res.status(400).json({ message: 'Decision must be "approve" or "reject".' });
    }

    const order = orderRepo.findOrderByReference(db, reference);
    if (!order) {
      return res.status(404).json({ message: 'Order was not found.' });
    }

    if (
      (order.paymentMethod === 'INSTAPAY' || order.paymentMethod === 'MOBILE_WALLET') &&
      decision === 'approve' &&
      !order.proofFileKey
    ) {
      return res.status(400).json({
        message: 'Cannot approve transfer payment before the customer submits a payment screenshot.'
      });
    }

    const nowIso = new Date().toISOString();
    const isApprove = decision === 'approve';

    const updated = orderRepo.saveOrder(db, {
      ...order,
      status: isApprove ? 'successful' : 'failed',
      verified: isApprove,
      paymentStatus: isApprove ? 'PAID' : 'REJECTED',
      orderStatus: isApprove ? 'CONFIRMED' : 'REJECTED',
      proofStatus: order.proofFileKey ? (isApprove ? 'APPROVED' : 'REJECTED') : 'NOT_REQUIRED',
      verifiedByUserId: req.user.id,
      verifiedAt: nowIso,
      verificationNote: isApprove
        ? note || null
        : note || 'Transfer proof was rejected during verification. Please contact support or submit a clear screenshot.',
      failureReason: isApprove
        ? null
        : note || 'Transfer proof could not be verified by store administration.',
      updatedAt: nowIso
    });

    res.json({
      order: adminOrderView(db, updated, publicOrderView)
    });
  });

  return router;
}

module.exports = {
  createAdminRouter,
  adminOrderView
};
