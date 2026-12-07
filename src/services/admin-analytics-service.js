const DAY_MS = 24 * 60 * 60 * 1000;

const LIFECYCLE_BUCKETS = [
  'PENDING',
  'CONFIRMED',
  'PROCESSING',
  'PACKED',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
  'RETURNED'
];

const PAYMENT_STATUS_BUCKETS = [
  'UNPAID',
  'PENDING_VERIFICATION',
  'PAID',
  'REJECTED',
  'REFUNDED'
];

function pad2(n) {
  return String(n).padStart(2, '0');
}

function toIsoDateKey(isoString) {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/**
 * Resolves a preset or custom date filter into UTC ISO start/end bounds.
 */
function resolveDateRange({ range = '30d', start = '', end = '' } = {}, now = new Date()) {
  const allowed = new Set(['today', '7d', '30d', 'month', 'year', 'all', 'custom']);
  const normalized = allowed.has(String(range || '').toLowerCase())
    ? String(range).toLowerCase()
    : '30d';

  const endOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999));

  if (normalized === 'all') {
    return { range: 'all', startIso: null, endIso: null, label: 'All Time' };
  }

  if (normalized === 'today') {
    const startDt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0));
    return { range: 'today', startIso: startDt.toISOString(), endIso: endOfToday.toISOString(), label: 'Today' };
  }

  if (normalized === '7d') {
    const startDt = new Date(endOfToday.getTime() - 6 * DAY_MS);
    startDt.setUTCHours(0, 0, 0, 0);
    return { range: '7d', startIso: startDt.toISOString(), endIso: endOfToday.toISOString(), label: 'Last 7 Days' };
  }

  if (normalized === '30d') {
    const startDt = new Date(endOfToday.getTime() - 29 * DAY_MS);
    startDt.setUTCHours(0, 0, 0, 0);
    return { range: '30d', startIso: startDt.toISOString(), endIso: endOfToday.toISOString(), label: 'Last 30 Days' };
  }

  if (normalized === 'month') {
    const startDt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
    return { range: 'month', startIso: startDt.toISOString(), endIso: endOfToday.toISOString(), label: 'This Month' };
  }

  if (normalized === 'year') {
    const startDt = new Date(Date.UTC(now.getUTCFullYear(), 0, 1, 0, 0, 0, 0));
    return { range: 'year', startIso: startDt.toISOString(), endIso: endOfToday.toISOString(), label: 'This Year' };
  }

  const startStr = String(start || '').trim();
  const endStr = String(end || '').trim();
  const dateRe = /^\d{4}-\d{2}-\d{2}$/;
  if (!dateRe.test(startStr) || !dateRe.test(endStr)) {
    const err = new Error('Custom date range requires valid YYYY-MM-DD start and end dates.');
    err.status = 400;
    throw err;
  }
  const startDt = new Date(`${startStr}T00:00:00.000Z`);
  const endDt = new Date(`${endStr}T23:59:59.999Z`);
  if (Number.isNaN(startDt.getTime()) || Number.isNaN(endDt.getTime()) || startDt > endDt) {
    const err = new Error('Custom start date must be before or equal to end date.');
    err.status = 400;
    throw err;
  }
  return {
    range: 'custom',
    startIso: startDt.toISOString(),
    endIso: endDt.toISOString(),
    startDate: startStr,
    endDate: endStr,
    label: `${startStr} → ${endStr}`
  };
}

/**
 * Maps legacy or current order_status values cleanly into the 8-stage lifecycle taxonomy.
 */
function normalizeLifecycleStage(rawOrderStatus) {
  const s = String(rawOrderStatus || 'PENDING').trim().toUpperCase();
  if (s === 'CONFIRMED') return 'CONFIRMED';
  if (s === 'PROCESSING') return 'PROCESSING';
  if (s === 'PACKED') return 'PACKED';
  if (s === 'SHIPPED') return 'SHIPPED';
  if (s === 'DELIVERED') return 'DELIVERED';
  if (s === 'CANCELLED') return 'CANCELLED';
  if (s === 'RETURNED') return 'RETURNED';
  // Pending / Awaiting Payment Proof / Pending Verification
  return 'PENDING';
}

function safeJsonParse(raw, fallback) {
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

/**
 * Computes real SQLite-backed financial KPIs, status counts, trends, and breakdowns.
 */
function computeDashboardMetrics(db, query = {}) {
  const resolved = resolveDateRange(query);

  let rows;
  if (resolved.startIso && resolved.endIso) {
    rows = db
      .prepare('SELECT * FROM orders WHERE created_at >= ? AND created_at <= ? ORDER BY created_at DESC')
      .all(resolved.startIso, resolved.endIso);
  } else {
    rows = db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all();
  }

  // Exclude explicit test orders if marked, preserving all authentic customer orders.
  const validRows = rows.filter(r => {
    if (r.is_test_order === 1) return false;
    const pricing = safeJsonParse(r.pricing_json, {});
    return !pricing.isTest;
  });

  const orderStatusCounts = Object.fromEntries(LIFECYCLE_BUCKETS.map(k => [k, 0]));
  const paymentStatusCounts = Object.fromEntries(PAYMENT_STATUS_BUCKETS.map(k => [k, 0]));
  const methodMap = new Map();
  const productMap = new Map();
  const colorMap = new Map();
  const sizeMap = new Map();
  const governorateMap = new Map();
  const trendMap = new Map();

  let totalOrders = 0;
  let grossOrderValue = 0;
  let collectedAmount = 0;
  let refundedAmount = 0;
  let rejectedOrdersCount = 0;

  const outstandingBreakdown = {
    codUncollected: 0,
    awaitingCustomerProof: 0,
    pendingVerification: 0,
    rejectedProof: 0
  };

  for (const row of validRows) {
    const pricing = safeJsonParse(row.pricing_json, {});
    const items = safeJsonParse(row.items_json, []);
    const customer = safeJsonParse(row.customer_json, {});

    const orderTotal = Number(pricing.total || 0);
    const rawOrderStatus = String(row.order_status || '').toUpperCase();
    const lifecycleStage = normalizeLifecycleStage(rawOrderStatus);
    const payStatus = String(row.payment_status || (row.verified ? 'PAID' : 'UNPAID')).toUpperCase();
    const method = String(row.payment_method || 'COD').toUpperCase();
    const proofStatus = String(row.proof_status || 'NOT_REQUIRED').toUpperCase();

    totalOrders += 1;
    orderStatusCounts[lifecycleStage] += 1;
    if (rawOrderStatus === 'REJECTED') rejectedOrdersCount += 1;

    if (paymentStatusCounts[payStatus] !== undefined) {
      paymentStatusCounts[payStatus] += 1;
    }

    const isCancelled = lifecycleStage === 'CANCELLED';
    const isReturned = lifecycleStage === 'RETURNED';

    if (!isCancelled) {
      grossOrderValue += orderTotal;
    }

    let orderCollected = 0;
    if (payStatus === 'PAID') {
      orderCollected = Number(row.collected_amount ?? orderTotal);
      collectedAmount += orderCollected;
    } else if (payStatus === 'REFUNDED') {
      const refundedVal = Number(row.refunded_amount ?? orderTotal);
      refundedAmount += refundedVal;
    } else if (!isCancelled) {
      if (method === 'COD') {
        outstandingBreakdown.codUncollected += orderTotal;
      } else if (payStatus === 'PENDING_VERIFICATION') {
        outstandingBreakdown.pendingVerification += orderTotal;
      } else if (payStatus === 'REJECTED') {
        outstandingBreakdown.rejectedProof += orderTotal;
      } else if (proofStatus === 'REQUIRED' || payStatus === 'UNPAID') {
        outstandingBreakdown.awaitingCustomerProof += orderTotal;
      } else {
        outstandingBreakdown.pendingVerification += orderTotal;
      }
    }

    if (row.refunded_amount && payStatus !== 'REFUNDED') {
      refundedAmount += Number(row.refunded_amount || 0);
    }

    // Payment method aggregation
    if (!methodMap.has(method)) {
      methodMap.set(method, { method, count: 0, grossValue: 0, collectedValue: 0 });
    }
    const mEntry = methodMap.get(method);
    mEntry.count += 1;
    if (!isCancelled) mEntry.grossValue += orderTotal;
    mEntry.collectedValue += orderCollected;

    // Trend aggregation (UTC day key)
    const dayKey = toIsoDateKey(row.created_at);
    if (dayKey) {
      if (!trendMap.has(dayKey)) {
        trendMap.set(dayKey, { date: dayKey, orders: 0, grossValue: 0, collectedAmount: 0 });
      }
      const tEntry = trendMap.get(dayKey);
      tEntry.orders += 1;
      if (!isCancelled) tEntry.grossValue += orderTotal;
      tEntry.collectedAmount += orderCollected;
    }

    // Geographic aggregation (non-cancelled orders)
    if (!isCancelled) {
      const gov = String(customer.governorate || 'Unspecified').trim() || 'Unspecified';
      if (!governorateMap.has(gov)) {
        governorateMap.set(gov, { governorate: gov, orders: 0, grossValue: 0 });
      }
      const gEntry = governorateMap.get(gov);
      gEntry.orders += 1;
      gEntry.grossValue += orderTotal;
    }

    // Item-level insights (non-cancelled, non-returned orders represent active demand)
    if (!isCancelled && !isReturned && Array.isArray(items)) {
      for (const item of items) {
        const qty = Number(item.quantity || 0);
        const lineTotal = Number(item.lineTotal || Number(item.unitPrice || 0) * qty);
        const productName = String(item.name || item.id || 'Product');
        const colorName = String(item.displayName || item.color || item.colorId || 'Default');
        const sizeName = String(item.size || 'M');

        if (!productMap.has(productName)) {
          productMap.set(productName, { name: productName, units: 0, revenue: 0 });
        }
        const pEntry = productMap.get(productName);
        pEntry.units += qty;
        pEntry.revenue += lineTotal;

        if (!colorMap.has(colorName)) {
          colorMap.set(colorName, { color: colorName, units: 0 });
        }
        colorMap.get(colorName).units += qty;

        if (!sizeMap.has(sizeName)) {
          sizeMap.set(sizeName, { size: sizeName, units: 0 });
        }
        sizeMap.get(sizeName).units += qty;
      }
    }
  }

  const outstandingAmount =
    outstandingBreakdown.codUncollected +
    outstandingBreakdown.awaitingCustomerProof +
    outstandingBreakdown.pendingVerification +
    outstandingBreakdown.rejectedProof;

  const netCollected = collectedAmount - refundedAmount;

  const trends = Array.from(trendMap.values()).sort((a, b) => a.date.localeCompare(b.date));
  const paymentDistribution = Array.from(methodMap.values()).sort((a, b) => b.count - a.count);
  const topProducts = Array.from(productMap.values()).sort((a, b) => b.units - a.units).slice(0, 6);
  const topColors = Array.from(colorMap.values()).sort((a, b) => b.units - a.units).slice(0, 6);
  const topSizes = Array.from(sizeMap.values()).sort((a, b) => b.units - a.units).slice(0, 6);
  const topGovernorates = Array.from(governorateMap.values()).sort((a, b) => b.orders - a.orders).slice(0, 6);

  const recentOrders = validRows.slice(0, 8).map(r => {
    const pricing = safeJsonParse(r.pricing_json, {});
    const customer = safeJsonParse(r.customer_json, {});
    const items = safeJsonParse(r.items_json, []);
    return {
      reference: r.reference,
      customerName: `${customer.firstName || ''} ${customer.lastName || ''}`.trim() || 'Guest',
      customerPhone: customer.phone || '',
      governorate: customer.governorate || '',
      itemCount: Array.isArray(items) ? items.reduce((s, it) => s + Number(it.quantity || 0), 0) : 0,
      paymentMethod: r.payment_method,
      paymentStatus: r.payment_status || (r.verified ? 'PAID' : 'UNPAID'),
      orderStatus: r.order_status || (r.verified ? 'CONFIRMED' : 'PENDING_CONFIRMATION'),
      proofStatus: r.proof_status || 'NOT_REQUIRED',
      hasProof: Boolean(r.proof_file_key),
      total: Number(pricing.total || 0),
      createdAt: r.created_at
    };
  });

  return {
    currency: 'EGP',
    filter: resolved,
    kpis: {
      totalOrders,
      grossOrderValue,
      collectedAmount,
      outstandingAmount,
      outstandingBreakdown,
      refundedAmount,
      netCollected
    },
    ordersOverview: {
      ...orderStatusCounts,
      rejectedProofsCount: rejectedOrdersCount
    },
    paymentStatusCounts,
    analyticsPreview: {
      trends,
      paymentDistribution,
      topProducts,
      topColors,
      topSizes,
      topGovernorates
    },
    recentOrders
  };
}

/**
 * Returns live operational notifications from SQLite for sidebar counters and header bell.
 */
function getAdminNotifications(db) {
  const pendingProofs = db
    .prepare(
      `SELECT reference, payment_method, pricing_json, customer_json, proof_submitted_at, created_at
       FROM orders
       WHERE payment_status = 'PENDING_VERIFICATION' AND proof_status = 'SUBMITTED'
       ORDER BY proof_submitted_at DESC, created_at DESC`
    )
    .all();

  const awaitingCod = db
    .prepare(
      `SELECT COUNT(*) AS count
       FROM orders
       WHERE payment_method = 'COD' AND payment_status = 'UNPAID' AND UPPER(order_status) NOT IN ('CANCELLED', 'RETURNED')`
    )
    .get().count;

  const items = pendingProofs.map(row => {
    const pricing = safeJsonParse(row.pricing_json, {});
    const customer = safeJsonParse(row.customer_json, {});
    return {
      id: `proof-${row.reference}`,
      type: 'PROOF_REVIEW',
      reference: row.reference,
      title: `Payment proof awaiting review (#${row.reference})`,
      detail: `${customer.firstName || ''} ${customer.lastName || ''} · ${row.payment_method} · ${Number(pricing.total || 0).toLocaleString('en-US')} EGP`,
      createdAt: row.proof_submitted_at || row.created_at
    };
  });

  return {
    unreadCount: items.length,
    counters: {
      pendingProofs: pendingProofs.length,
      uncollectedCod: awaitingCod
    },
    items: items.slice(0, 12)
  };
}

module.exports = {
  LIFECYCLE_BUCKETS,
  PAYMENT_STATUS_BUCKETS,
  resolveDateRange,
  normalizeLifecycleStage,
  computeDashboardMetrics,
  getAdminNotifications
};
