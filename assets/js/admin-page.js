(() => {
  const auth = window.DVTCHAuth;
  if (!auth) return;

  const SIDEBAR_STORAGE_KEY = 'dvtch-admin-sidebar-collapsed';

  const shell = document.getElementById('admin-shell');
  const backdrop = document.getElementById('admin-backdrop');
  const navContainer = document.getElementById('admin-nav');
  const viewRoot = document.getElementById('admin-view-root');
  const pageTitleEl = document.getElementById('header-page-title');
  const breadcrumbEl = document.getElementById('header-breadcrumb');
  const alertBox = document.getElementById('admin-alert');
  const alertText = document.getElementById('admin-alert-text');

  const collapseBtn = document.getElementById('sidebar-collapse-btn');
  const mobileOpenBtn = document.getElementById('mobile-nav-open');
  const mobileCloseBtn = document.getElementById('sidebar-mobile-close');

  const searchForm = document.getElementById('header-search-form');
  const searchInput = document.getElementById('header-search-input');

  const notifBtn = document.getElementById('notif-toggle-btn');
  const notifDropdown = document.getElementById('notif-dropdown');
  const notifList = document.getElementById('notif-list');
  const notifRefreshBtn = document.getElementById('notif-refresh-btn');
  const bellCountEl = document.getElementById('header-bell-count');

  const profileBtn = document.getElementById('profile-menu-btn');
  const profileDropdown = document.getElementById('profile-dropdown');
  const logoutBtn = document.getElementById('header-logout-btn');

  // Proof Review Modal elements
  const reviewModal = document.getElementById('proof-review-modal');
  const reviewClose = document.getElementById('review-modal-close');
  const reviewTitle = document.getElementById('review-modal-title');
  const reviewMeta = document.getElementById('review-modal-meta');
  const reviewProofBox = document.getElementById('review-proof-box');
  const reviewProofImg = document.getElementById('review-proof-img');
  const reviewNoProof = document.getElementById('review-no-proof');
  const reviewNoteInput = document.getElementById('review-note-input');
  const approveBtn = document.getElementById('review-approve-btn');
  const rejectBtn = document.getElementById('review-reject-btn');

  const ICONS = {
    dashboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>',
    products: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>',
    categories: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
    media: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>',
    homepage: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18"/><path d="M9 21V9"/></svg>',
    inventory: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/></svg>',
    orders: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>',
    payments: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>',
    shipping: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M1 3h15v13H1z"/><path d="M16 8h4l3 3v5h-7z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>',
    qr: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM18 18h3v3h-3zM14 20h2"/></svg>',
    customers: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    analytics: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>',
    reports: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>',
    logs: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M9 15h6"/></svg>',
    settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1.02 1.4 1.09H21a2 2 0 0 1 0 4h-.09c-.63.07-1.14.49-1.51 1z"/></svg>',
    profile: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
    logout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>'
  };

  const NAV_GROUPS = [
    {
      title: 'Overview',
      items: [
        { key: 'dashboard', label: 'Dashboard', icon: 'dashboard', breadcrumb: 'Admin / Overview' }
      ]
    },
    {
      title: 'Store Management',
      items: [
        { key: 'products', label: 'Products', icon: 'products', breadcrumb: 'Admin / Store Management', phase: 'Phase 3' },
        { key: 'categories', label: 'Categories & Collections', icon: 'categories', breadcrumb: 'Admin / Store Management', phase: 'Phase 6' },
        { key: 'media', label: 'Media Library', icon: 'media', breadcrumb: 'Admin / Store Management', phase: 'Phase 6' },
        { key: 'homepage', label: 'Homepage Editor', icon: 'homepage', breadcrumb: 'Admin / Store Management', phase: 'Phase 6' },
        { key: 'inventory', label: 'Inventory', icon: 'inventory', breadcrumb: 'Admin / Store Management', phase: 'Phase 6' }
      ]
    },
    {
      title: 'Orders & Operations',
      items: [
        { key: 'orders', label: 'Orders', icon: 'orders', breadcrumb: 'Admin / Orders & Operations', badgeKey: 'pendingProofs' },
        { key: 'payments', label: 'Payments', icon: 'payments', breadcrumb: 'Admin / Orders & Operations', phase: 'Phase 4' },
        { key: 'shipping', label: 'Shipping & Delivery', icon: 'shipping', breadcrumb: 'Admin / Orders & Operations', phase: 'Phase 4' },
        { key: 'qr', label: 'QR Verification', icon: 'qr', breadcrumb: 'Admin / Orders & Operations', phase: 'Phase 4' },
        { key: 'customers', label: 'Customers', icon: 'customers', breadcrumb: 'Admin / Orders & Operations' }
      ]
    },
    {
      title: 'Analytics & Reports',
      items: [
        { key: 'analytics', label: 'Sales Analytics', icon: 'analytics', breadcrumb: 'Admin / Analytics & Reports', phase: 'Phase 5' },
        { key: 'reports', label: 'Reports & Excel', icon: 'reports', breadcrumb: 'Admin / Analytics & Reports', phase: 'Phase 5' },
        { key: 'logs', label: 'Activity Logs', icon: 'logs', breadcrumb: 'Admin / Analytics & Reports', phase: 'Phase 6' }
      ]
    },
    {
      title: 'System',
      items: [
        { key: 'settings', label: 'Settings', icon: 'settings', breadcrumb: 'Admin / System', phase: 'Phase 6' },
        { key: 'profile', label: 'Administrator Profile', icon: 'profile', breadcrumb: 'Admin / System' },
        { key: 'logout', label: 'Logout', icon: 'logout', action: 'logout' }
      ]
    }
  ];

  const ALL_ROUTES = new Map();
  NAV_GROUPS.forEach(g => g.items.forEach(item => {
    if (!item.action) ALL_ROUTES.set(item.key, item);
  }));

  const state = {
    currentAdmin: null,
    route: 'dashboard',
    routeParams: {},
    dateFilter: { range: '30d', start: '', end: '' },
    dashboardData: null,
    notifications: { unreadCount: 0, counters: { pendingProofs: 0, uncollectedCod: 0 }, items: [] },
    cachedOrders: [],
    cachedUsers: [],
    orderStatusFilter: 'ALL',
    searchQuery: '',
    reviewingOrder: null,
    activeProofBlobUrl: null
  };

  const esc = v =>
    String(v ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

  const formatEGP = v => `${Number(v || 0).toLocaleString('en-US')} EGP`;

  function formatDateShort(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString('en-EG', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function statusPillClass(rawStatus) {
    const s = String(rawStatus || '').toUpperCase();
    if (['PAID', 'APPROVED', 'ACTIVE', 'CONFIRMED', 'DELIVERED'].includes(s)) return 'is-success';
    if (['PENDING_VERIFICATION', 'SUBMITTED', 'PENDING', 'PENDING_CONFIRMATION', 'AWAITING_PAYMENT_PROOF', 'PROCESSING', 'PACKED', 'SHIPPED'].includes(s)) return 'is-warning';
    if (['REJECTED', 'DISABLED', 'CANCELLED', 'REFUNDED', 'RETURNED'].includes(s)) return 'is-danger';
    return '';
  }

  function showAlert(kind, msg) {
    if (!alertBox || !alertText) return;
    alertBox.hidden = !msg;
    alertBox.className = `ad-alert ${kind === 'success' ? 'is-success' : 'is-error'}`;
    alertText.textContent = msg || '';
  }

  function closeMobileSidebar() {
    shell.classList.remove('is-mobile-nav-open');
    backdrop?.classList.remove('is-open');
  }

  function openMobileSidebar() {
    shell.classList.add('is-mobile-nav-open');
    backdrop?.classList.add('is-open');
  }

  function toggleCollapsedSidebar() {
    const next = !shell.classList.contains('is-collapsed');
    shell.classList.toggle('is-collapsed', next);
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? '1' : '0');
    } catch {}
  }

  function renderSidebar() {
    const counters = state.notifications?.counters || {};
    navContainer.innerHTML = NAV_GROUPS.map(group => `
      <div class="ad-nav-group">
        <div class="ad-nav-group-title">${esc(group.title)}</div>
        ${group.items.map(item => {
          const isActive = item.key === state.route;
          const badgeCount = item.badgeKey ? Number(counters[item.badgeKey] || 0) : 0;
          if (item.action === 'logout') {
            return `
              <button type="button" class="ad-nav-item is-danger" data-admin-action="logout" data-tooltip="${esc(item.label)}">
                ${ICONS[item.icon] || ''}
                <span class="ad-nav-label">${esc(item.label)}</span>
              </button>`;
          }
          return `
            <a class="ad-nav-item ${isActive ? 'is-active' : ''}" href="#/${esc(item.key)}" data-route="${esc(item.key)}" data-tooltip="${esc(item.label)}">
              ${ICONS[item.icon] || ''}
              <span class="ad-nav-label">${esc(item.label)}</span>
              ${badgeCount > 0 ? `<span class="ad-nav-badge">${badgeCount}</span>` : ''}
            </a>`;
        }).join('')}
      </div>
    `).join('');
  }

  function parseHashRoute() {
    const raw = String(window.location.hash || '').replace(/^#\/?/, '').trim();
    if (!raw) return { key: 'dashboard', params: {} };
    const [pathPart, queryPart] = raw.split('?');
    const cleanKey = pathPart.split('/')[0].toLowerCase() || 'dashboard';
    const params = {};
    if (queryPart) {
      new URLSearchParams(queryPart).forEach((v, k) => { params[k] = v; });
    }
    if (!ALL_ROUTES.has(cleanKey)) return { key: 'dashboard', params };
    return { key: cleanKey, params };
  }

  function renderTrendSvg(trends) {
    if (!Array.isArray(trends) || !trends.length) {
      return '<p class="ad-card-note" style="padding:24px 0;text-align:center">No order activity recorded inside this date range yet.</p>';
    }
    const width = 560;
    const height = 200;
    const padL = 44;
    const padR = 16;
    const padT = 18;
    const padB = 28;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const maxVal = Math.max(100, ...trends.map(t => Math.max(t.grossValue, t.collectedAmount)));
    const count = trends.length;
    const stepX = count > 1 ? plotW / (count - 1) : 0;

    const ptX = idx => (count === 1 ? padL + plotW / 2 : padL + idx * stepX);
    const ptY = val => padT + plotH - (val / maxVal) * plotH;

    const grossPts = trends.map((t, i) => `${ptX(i).toFixed(1)},${ptY(t.grossValue).toFixed(1)}`).join(' ');
    const collPts = trends.map((t, i) => `${ptX(i).toFixed(1)},${ptY(t.collectedAmount).toFixed(1)}`).join(' ');

    const yTicks = [0, 0.5, 1].map(frac => {
      const y = (padT + plotH - frac * plotH).toFixed(1);
      const label = Math.round(frac * maxVal).toLocaleString('en-US');
      return `<line x1="${padL}" y1="${y}" x2="${width - padR}" y2="${y}" stroke="#EFECE5" stroke-width="1" /><text x="${padL - 6}" y="${Number(y) + 4}" text-anchor="end" font-size="10" fill="#8C8C86" font-family="DM Mono, monospace">${label}</text>`;
    }).join('');

    const dots = trends.map((t, i) => {
      const x = ptX(i).toFixed(1);
      const yG = ptY(t.grossValue).toFixed(1);
      const yC = ptY(t.collectedAmount).toFixed(1);
      const lbl = t.date.slice(5);
      const showLabel = count <= 10 || i === 0 || i === count - 1 || i % Math.ceil(count / 6) === 0;
      return `
        <circle cx="${x}" cy="${yG}" r="4.5" fill="#EF4F2B"><title>${esc(t.date)}: Gross ${formatEGP(t.grossValue)} · ${t.orders} order(s)</title></circle>
        <circle cx="${x}" cy="${yC}" r="4" fill="#16794C"><title>${esc(t.date)}: Collected ${formatEGP(t.collectedAmount)}</title></circle>
        ${showLabel ? `<text x="${x}" y="${height - 8}" text-anchor="middle" font-size="10" fill="#8C8C86" font-family="DM Mono, monospace">${esc(lbl)}</text>` : ''}
      `;
    }).join('');

    return `
      <svg class="ad-chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Gross order value and collected amount trend">
        ${yTicks}
        ${count > 1 ? `<polyline fill="none" stroke="#EF4F2B" stroke-width="2.5" stroke-linejoin="round" points="${grossPts}" />` : ''}
        ${count > 1 ? `<polyline fill="none" stroke="#16794C" stroke-width="2.5" stroke-linejoin="round" points="${collPts}" />` : ''}
        ${dots}
      </svg>`;
  }

  function renderBarBreakdown(rows, labelKey, valueKey, { suffix = '', fillClass = '' } = {}) {
    if (!Array.isArray(rows) || !rows.length) {
      return '<p class="ad-card-note">No records in selected period.</p>';
    }
    const max = Math.max(1, ...rows.map(r => Number(r[valueKey] || 0)));
    return `<div class="ad-bar-list">${rows.map(r => {
      const val = Number(r[valueKey] || 0);
      const pct = Math.max(4, Math.round((val / max) * 100));
      return `
        <div class="ad-bar-row">
          <div class="ad-bar-meta">
            <span>${esc(r[labelKey])}</span>
            <span>${val.toLocaleString('en-US')}${esc(suffix)}</span>
          </div>
          <div class="ad-bar-track"><div class="ad-bar-fill ${fillClass}" style="width:${pct}%"></div></div>
        </div>`;
    }).join('')}</div>`;
  }

  function renderDashboardView() {
    const data = state.dashboardData;
    if (!data) {
      viewRoot.innerHTML = '<div class="ad-card"><p class="ad-card-note">Loading live store metrics…</p></div>';
      return;
    }

    const { kpis, ordersOverview, analyticsPreview, recentOrders, filter } = data;
    const ob = kpis.outstandingBreakdown || {};
    const presets = [
      { id: 'today', label: 'Today' },
      { id: '7d', label: 'Last 7 Days' },
      { id: '30d', label: 'Last 30 Days' },
      { id: 'month', label: 'This Month' },
      { id: 'year', label: 'This Year' },
      { id: 'all', label: 'All Time' }
    ];

    const lifecycleStages = [
      { key: 'PENDING', label: 'Pending' },
      { key: 'CONFIRMED', label: 'Confirmed' },
      { key: 'PROCESSING', label: 'Processing' },
      { key: 'PACKED', label: 'Packed' },
      { key: 'SHIPPED', label: 'Shipped' },
      { key: 'DELIVERED', label: 'Delivered' },
      { key: 'CANCELLED', label: 'Cancelled' },
      { key: 'RETURNED', label: 'Returned' }
    ];

    const payMethodRows = (analyticsPreview.paymentDistribution || []).map(p => ({
      label: `${p.method} (${p.count})`,
      grossValue: p.grossValue
    }));

    viewRoot.innerHTML = `
      <!-- Layer 1.2: Date Filters -->
      <section class="ad-filter-bar" aria-label="Dashboard Date Filters">
        <div class="ad-preset-pills">
          ${presets.map(p => `<button type="button" class="ad-pill-btn ${state.dateFilter.range === p.id ? 'is-active' : ''}" data-date-preset="${p.id}">${esc(p.label)}</button>`).join('')}
        </div>
        <form id="custom-date-form" class="ad-custom-range">
          <input id="filter-start-date" type="date" aria-label="Start date" value="${esc(state.dateFilter.start || '')}" />
          <span style="color:var(--ad-muted);font-size:12px">to</span>
          <input id="filter-end-date" type="date" aria-label="End date" value="${esc(state.dateFilter.end || '')}" />
          <button type="submit" class="ad-btn-secondary">Apply Custom</button>
          <button type="button" class="ad-btn-primary" id="dashboard-refresh-btn">Refresh</button>
        </form>
      </section>

      <!-- Layer 1.1: Financial KPI Cards -->
      <section class="ad-kpi-grid" aria-label="Financial KPIs">
        <article class="ad-kpi-card is-highlight">
          <div class="ad-kpi-head">
            <span class="ad-kpi-title">Total Orders</span>
            <button type="button" class="ad-help-tip" data-tip="Count of real non-test orders placed during ${esc(filter.label)}.">?</button>
          </div>
          <strong class="ad-kpi-value">${kpis.totalOrders.toLocaleString('en-US')}</strong>
          <span class="ad-kpi-sub">Period: ${esc(filter.label)}</span>
        </article>

        <article class="ad-kpi-card">
          <div class="ad-kpi-head">
            <span class="ad-kpi-title">Gross Order Value</span>
            <button type="button" class="ad-help-tip" data-tip="Total order value excluding CANCELLED orders. Distinct from collected cash until verified.">?</button>
          </div>
          <strong class="ad-kpi-value">${formatEGP(kpis.grossOrderValue)}</strong>
          <span class="ad-kpi-sub">Placed value excl. cancelled orders</span>
        </article>

        <article class="ad-kpi-card is-collected">
          <div class="ad-kpi-head">
            <span class="ad-kpi-title">Collected Amount</span>
            <button type="button" class="ad-help-tip" data-tip="Money actually received and marked PAID after transfer verification or confirmed COD collection.">?</button>
          </div>
          <strong class="ad-kpi-value">${formatEGP(kpis.collectedAmount)}</strong>
          <span class="ad-kpi-sub">Verified &amp; collected payments only</span>
        </article>

        <article class="ad-kpi-card is-outstanding">
          <div class="ad-kpi-head">
            <span class="ad-kpi-title">Outstanding Amount</span>
            <button type="button" class="ad-help-tip" data-tip="Non-cancelled orders still awaiting collection or admin verification.">?</button>
          </div>
          <strong class="ad-kpi-value">${formatEGP(kpis.outstandingAmount)}</strong>
          <div class="ad-kpi-breakdown">
            <span class="ad-mini-chip">COD: ${formatEGP(ob.codUncollected || 0)}</span>
            <span class="ad-mini-chip">Pending Review: ${formatEGP(ob.pendingVerification || 0)}</span>
            <span class="ad-mini-chip">Awaiting Proof: ${formatEGP(ob.awaitingCustomerProof || 0)}</span>
            ${ob.rejectedProof ? `<span class="ad-mini-chip">Rejected: ${formatEGP(ob.rejectedProof)}</span>` : ''}
          </div>
        </article>

        <article class="ad-kpi-card">
          <div class="ad-kpi-head">
            <span class="ad-kpi-title">Refunded Amount</span>
            <button type="button" class="ad-help-tip" data-tip="Total confirmed refunds issued back to customers in the selected period.">?</button>
          </div>
          <strong class="ad-kpi-value">${formatEGP(kpis.refundedAmount)}</strong>
          <span class="ad-kpi-sub">Confirmed refund transactions</span>
        </article>

        <article class="ad-kpi-card is-collected">
          <div class="ad-kpi-head">
            <span class="ad-kpi-title">Net Collected</span>
            <button type="button" class="ad-help-tip" data-tip="Collected Amount minus Confirmed Refunds in ${esc(filter.label)}.">?</button>
          </div>
          <strong class="ad-kpi-value">${formatEGP(kpis.netCollected)}</strong>
          <span class="ad-kpi-sub">Collected Amount − Refunds</span>
        </article>
      </section>

      <!-- Layer 1.3: Orders Overview by Lifecycle Stage -->
      <section class="ad-card" aria-label="Orders Overview">
        <div class="ad-card-head">
          <h2>Orders Overview</h2>
          <span class="ad-card-note">
            ${ordersOverview.rejectedProofsCount ? `${ordersOverview.rejectedProofsCount} rejected transfer(s) also flagged · ` : ''}Click a status to filter Orders
          </span>
        </div>
        <div class="ad-status-strip">
          ${lifecycleStages.map(st => `
            <button type="button" class="ad-status-box" data-jump-status="${st.key}">
              <small>${esc(st.label)}</small>
              <strong>${Number(ordersOverview[st.key] || 0)}</strong>
            </button>
          `).join('')}
        </div>
      </section>

      <!-- Layer 1.4: Analytics Preview -->
      <section class="ad-analytics-split" aria-label="Sales and Payment Analytics Preview">
        <article class="ad-card">
          <div class="ad-card-head">
            <h2>Sales vs. Collected Trend</h2>
            <div class="ad-legend">
              <span class="ad-legend-item"><span class="ad-dot" style="background:var(--ad-accent)"></span>Gross Order Value</span>
              <span class="ad-legend-item"><span class="ad-dot" style="background:var(--ad-success)"></span>Collected Amount</span>
            </div>
          </div>
          <div class="ad-chart-wrap">${renderTrendSvg(analyticsPreview.trends)}</div>
        </article>

        <article class="ad-card">
          <div class="ad-card-head">
            <h2>Payment Method Distribution</h2>
            <span class="ad-card-note">Gross EGP</span>
          </div>
          ${renderBarBreakdown(payMethodRows, 'label', 'grossValue', { suffix: ' EGP', fillClass: 'is-ink' })}
        </article>
      </section>

      <section class="ad-insights-grid" aria-label="Demand Insights">
        <article class="ad-card">
          <div class="ad-card-head"><h2>Top Products</h2><span class="ad-card-note">Units</span></div>
          ${renderBarBreakdown(analyticsPreview.topProducts, 'name', 'units', { suffix: ' pcs' })}
        </article>
        <article class="ad-card">
          <div class="ad-card-head"><h2>Requested Colors</h2><span class="ad-card-note">Units</span></div>
          ${renderBarBreakdown(analyticsPreview.topColors, 'color', 'units', { suffix: ' pcs', fillClass: 'is-ink' })}
        </article>
        <article class="ad-card">
          <div class="ad-card-head"><h2>Requested Sizes</h2><span class="ad-card-note">Units</span></div>
          ${renderBarBreakdown(analyticsPreview.topSizes, 'size', 'units', { suffix: ' pcs', fillClass: 'is-success' })}
        </article>
        <article class="ad-card">
          <div class="ad-card-head"><h2>Top Governorates</h2><span class="ad-card-note">Orders</span></div>
          ${renderBarBreakdown(analyticsPreview.topGovernorates, 'governorate', 'orders', { suffix: ' ord', fillClass: 'is-ink' })}
        </article>
      </section>

      <!-- Layer 1.5: Recent Orders -->
      <section class="ad-card" aria-label="Recent Orders">
        <div class="ad-card-head">
          <h2>Recent Orders</h2>
          <a class="ad-btn-secondary" href="#/orders">Manage All Orders →</a>
        </div>
        <div class="ad-table-wrap">
          <table class="ad-table">
            <thead>
              <tr>
                <th>Order Ref</th>
                <th>Customer</th>
                <th>Method</th>
                <th>Payment</th>
                <th>Order Status</th>
                <th>Total</th>
                <th>Date</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              ${recentOrders.length ? recentOrders.map(o => `
                <tr>
                  <td data-label="Order Ref"><strong style="font-family:var(--ad-font-mono);font-size:12.5px">#${esc(o.reference)}</strong></td>
                  <td data-label="Customer"><span>${esc(o.customerName)}<br/><small style="color:var(--ad-muted)">${esc(o.customerPhone)}</small></span></td>
                  <td data-label="Method"><span class="ad-pill">${esc(o.paymentMethod)}</span></td>
                  <td data-label="Payment"><span class="ad-pill ${statusPillClass(o.paymentStatus)}">${esc(o.paymentStatus)}</span></td>
                  <td data-label="Order Status"><span class="ad-pill ${statusPillClass(o.orderStatus)}">${esc(o.orderStatus)}</span></td>
                  <td data-label="Total"><strong>${formatEGP(o.total)}</strong></td>
                  <td data-label="Date">${esc(formatDateShort(o.createdAt))}</td>
                  <td data-label="Action"><button type="button" class="ad-mini-btn" data-review-order="${esc(o.reference)}">${o.hasProof ? 'Review Proof' : 'Inspect'}</button></td>
                </tr>
              `).join('') : '<tr><td colspan="8" style="color:var(--ad-muted)">No orders match this date filter.</td></tr>'}
            </tbody>
          </table>
        </div>
      </section>
    `;
  }

  function renderOrdersView() {
    const q = state.searchQuery.trim().toLowerCase();
    const filtered = state.cachedOrders.filter(o => {
      if (q) {
        const hay = `${o.reference} ${o.customer?.firstName || ''} ${o.customer?.lastName || ''} ${o.customer?.phone || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (state.orderStatusFilter && state.orderStatusFilter !== 'ALL') {
        const raw = String(o.orderStatus || '').toUpperCase();
        if (state.orderStatusFilter === 'PENDING') {
          return ['PENDING', 'PENDING_CONFIRMATION', 'AWAITING_PAYMENT_PROOF', 'PENDING_VERIFICATION'].includes(raw);
        }
        return raw === state.orderStatusFilter;
      }
      return true;
    });

    viewRoot.innerHTML = `
      <section class="ad-filter-bar">
        <div class="ad-preset-pills">
          ${['ALL', 'PENDING', 'CONFIRMED', 'REJECTED'].map(st => `
            <button type="button" class="ad-pill-btn ${state.orderStatusFilter === st ? 'is-active' : ''}" data-orders-filter="${st}">${esc(st)}</button>
          `).join('')}
        </div>
        <span class="ad-card-note">Showing ${filtered.length} of ${state.cachedOrders.length} orders · Full lifecycle editor arrives in Phase 2</span>
      </section>
      <section class="ad-card">
        <div class="ad-card-head">
          <h2>Orders &amp; Proof Verification</h2>
          <button type="button" class="ad-btn-secondary" id="orders-refresh-btn">Refresh</button>
        </div>
        <div class="ad-table-wrap">
          <table class="ad-table">
            <thead>
              <tr>
                <th>Order Ref</th>
                <th>Customer</th>
                <th>Method</th>
                <th>Total</th>
                <th>Payment / Proof</th>
                <th>Order Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length ? filtered.map(o => `
                <tr>
                  <td data-label="Order Ref"><strong style="font-family:var(--ad-font-mono);font-size:12.5px">#${esc(o.reference)}</strong></td>
                  <td data-label="Customer"><span>${esc(o.customer?.firstName)} ${esc(o.customer?.lastName)}<br/><small style="color:var(--ad-muted)">${esc(o.customer?.phone)}</small></span></td>
                  <td data-label="Method"><span class="ad-pill">${esc(o.paymentMethod)}</span></td>
                  <td data-label="Total"><strong>${formatEGP(o.pricing?.total)}</strong></td>
                  <td data-label="Payment / Proof">
                    <span class="ad-pill ${statusPillClass(o.paymentStatus)}">${esc(o.paymentStatus)}</span>
                    <span class="ad-pill ${statusPillClass(o.proofStatus)}">${esc(o.proofStatus)}</span>
                  </td>
                  <td data-label="Order Status"><span class="ad-pill ${statusPillClass(o.orderStatus)}">${esc(o.orderStatus)}</span></td>
                  <td data-label="Action"><button type="button" class="ad-mini-btn" data-review-order="${esc(o.reference)}">${o.hasProof ? 'Review Proof' : 'Review Order'}</button></td>
                </tr>
              `).join('') : '<tr><td colspan="7" style="color:var(--ad-muted)">No matching orders found.</td></tr>'}
            </tbody>
          </table>
        </div>
      </section>
    `;
  }

  function renderCustomersView() {
    const q = state.searchQuery.trim().toLowerCase();
    const users = state.cachedUsers.filter(u => {
      if (!q) return true;
      return `${u.firstName} ${u.lastName} ${u.email} ${u.role}`.toLowerCase().includes(q);
    });

    viewRoot.innerHTML = `
      <section class="ad-card">
        <div class="ad-card-head">
          <h2>Registered Accounts &amp; Access</h2>
          <span class="ad-card-note">${users.length} account(s) · Order spending insights arrive in Phase 6</span>
        </div>
        <div class="ad-table-wrap">
          <table class="ad-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              ${users.map(u => {
                const isSelf = state.currentAdmin && u.id === state.currentAdmin.id;
                const nextStatus = u.status === 'active' ? 'disabled' : 'active';
                return `
                  <tr>
                    <td data-label="Name"><strong>${esc(u.firstName)} ${esc(u.lastName)}</strong></td>
                    <td data-label="Email">${esc(u.email)}</td>
                    <td data-label="Role"><span class="ad-pill ${u.role === 'administrator' ? 'is-accent' : ''}">${esc(u.role)}</span></td>
                    <td data-label="Status"><span class="ad-pill ${statusPillClass(u.status)}">${esc(u.status)}</span></td>
                    <td data-label="Action">
                      <button type="button" class="ad-mini-btn" data-toggle-status="${esc(u.id)}" data-next-status="${esc(nextStatus)}" ${isSelf ? 'disabled title="Cannot disable your own account"' : ''}>
                        ${u.status === 'active' ? 'Disable' : 'Activate'}
                      </button>
                    </td>
                  </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </section>
    `;
  }

  function renderProfileView() {
    const u = state.currentAdmin;
    viewRoot.innerHTML = `
      <section class="ad-card">
        <div class="ad-card-head">
          <h2>Administrator Session</h2>
          <span class="ad-pill is-accent">Administrator Verified</span>
        </div>
        <div class="ad-kv-grid">
          <div class="ad-kv"><small>Full Name</small><strong>${esc(u?.firstName)} ${esc(u?.lastName)}</strong></div>
          <div class="ad-kv"><small>Email Address</small><strong>${esc(u?.email)}</strong></div>
          <div class="ad-kv"><small>Account Status</small><strong style="text-transform:capitalize">${esc(u?.status)}</strong></div>
          <div class="ad-kv"><small>Assigned Roles</small><strong>${esc((u?.roles || []).join(', '))}</strong></div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:10px">
          <a class="ad-btn-secondary" href="/account/">Open Customer Portal ↗</a>
          <button type="button" class="ad-btn-primary" data-admin-action="logout">Sign Out Securely</button>
        </div>
      </section>
    `;
  }

  function renderScheduledModuleView(routeMeta) {
    const kpis = state.dashboardData?.kpis;
    viewRoot.innerHTML = `
      <section class="ad-module-placeholder">
        <span class="ad-phase-tag">${esc(routeMeta.phase || 'Upcoming Phase')}</span>
        <h2>${esc(routeMeta.label)}</h2>
        <p>This module is wired into the persistent DV TCH Admin navigation shell and will be implemented in <strong>${esc(routeMeta.phase)}</strong> in strict execution order. Live store metrics and order operations remain immediately accessible on the Dashboard and Orders views.</p>
        ${kpis ? `
          <div class="ad-kv-grid">
            <div class="ad-kv"><small>Active Period Orders</small><strong>${kpis.totalOrders.toLocaleString('en-US')} order(s)</strong></div>
            <div class="ad-kv"><small>Verified Collected</small><strong>${formatEGP(kpis.collectedAmount)}</strong></div>
          </div>` : ''}
        <div style="display:flex;flex-wrap:wrap;gap:10px">
          <a class="ad-btn-primary" href="#/dashboard">← Return to Dashboard</a>
          <a class="ad-btn-secondary" href="#/orders">Manage Orders</a>
        </div>
      </section>
    `;
  }

  function renderCurrentRoute() {
    const routeMeta = ALL_ROUTES.get(state.route) || ALL_ROUTES.get('dashboard');
    pageTitleEl.textContent = routeMeta.label;
    breadcrumbEl.textContent = routeMeta.breadcrumb || 'Admin';
    renderSidebar();

    if (state.route === 'dashboard') {
      renderDashboardView();
    } else if (state.route === 'orders') {
      renderOrdersView();
    } else if (state.route === 'customers') {
      renderCustomersView();
    } else if (state.route === 'profile') {
      renderProfileView();
    } else {
      renderScheduledModuleView(routeMeta);
    }
  }

  async function loadDashboardData() {
    const params = new URLSearchParams({ range: state.dateFilter.range });
    if (state.dateFilter.range === 'custom') {
      params.set('start', state.dateFilter.start);
      params.set('end', state.dateFilter.end);
    }
    const res = await auth.authFetch(`/api/admin/dashboard?${params.toString()}`);
    if (res.status === 403) {
      window.location.replace('/account/?forbidden=1');
      return;
    }
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Unable to load dashboard analytics.');
    state.dashboardData = data;
  }

  async function loadNotifications() {
    const res = await auth.authFetch('/api/admin/notifications');
    if (!res.ok) return;
    const data = await res.json();
    state.notifications = data;
    const count = Number(data.unreadCount || 0);
    bellCountEl.textContent = String(count);
    bellCountEl.setAttribute('data-count', String(count));
    notifList.innerHTML = data.items?.length
      ? data.items.map(it => `
          <button type="button" class="ad-notif-item" data-review-order="${esc(it.reference)}">
            <strong>${esc(it.title)}</strong>
            <span>${esc(it.detail)}</span>
          </button>
        `).join('')
      : '<p class="ad-card-note" style="margin:6px 4px">All transfer proofs are up to date.</p>';
  }

  async function loadOrdersAndUsers() {
    const [ordRes, usrRes] = await Promise.all([
      auth.authFetch('/api/admin/orders'),
      auth.authFetch('/api/admin/users')
    ]);
    if (ordRes.status === 403 || usrRes.status === 403) {
      window.location.replace('/account/?forbidden=1');
      return;
    }
    const ordData = await ordRes.json();
    const usrData = await usrRes.json();
    state.cachedOrders = Array.isArray(ordData.orders) ? ordData.orders : [];
    state.cachedUsers = Array.isArray(usrData.users) ? usrData.users : [];
  }

  async function openReviewModal(reference) {
    if (!state.cachedOrders.length) await loadOrdersAndUsers();
    const order = state.cachedOrders.find(o => o.reference === reference);
    if (!order || !reviewModal) return;

    state.reviewingOrder = order;
    reviewTitle.textContent = `Order #${order.reference}`;
    reviewNoteInput.value = order.verificationNote || '';

    reviewMeta.innerHTML = `
      <div class="ad-kv"><small>Customer</small><strong>${esc(order.customer?.firstName)} ${esc(order.customer?.lastName)} · ${esc(order.customer?.phone)}</strong></div>
      <div class="ad-kv"><small>Method &amp; Total</small><strong>${esc(order.paymentMethod)} · ${formatEGP(order.pricing?.total)}</strong></div>
      <div class="ad-kv"><small>Payment Status</small><strong>${esc(order.paymentStatus)}</strong></div>
      <div class="ad-kv"><small>Order / Proof</small><strong>${esc(order.orderStatus)} · ${esc(order.proofStatus)}</strong></div>
    `;

    const needsProofBeforeApprove =
      (order.paymentMethod === 'INSTAPAY' || order.paymentMethod === 'MOBILE_WALLET') && !order.hasProof;
    approveBtn.disabled = needsProofBeforeApprove;
    rejectBtn.disabled = false;

    if (order.hasProof) {
      reviewNoProof.hidden = true;
      reviewProofBox.hidden = false;
      try {
        const res = await auth.authFetch(`/api/admin/orders/${encodeURIComponent(order.reference)}/proof`);
        if (!res.ok) throw new Error('Unable to load proof image.');
        const blob = await res.blob();
        if (state.activeProofBlobUrl) URL.revokeObjectURL(state.activeProofBlobUrl);
        state.activeProofBlobUrl = URL.createObjectURL(blob);
        reviewProofImg.src = state.activeProofBlobUrl;
      } catch (err) {
        reviewProofBox.hidden = true;
        reviewNoProof.hidden = false;
        showAlert('error', err.message || 'Unable to load payment screenshot.');
      }
    } else {
      reviewProofBox.hidden = true;
      reviewNoProof.hidden = false;
    }
    reviewModal.hidden = false;
    notifDropdown.hidden = true;
  }

  function closeReviewModal() {
    if (state.activeProofBlobUrl) {
      URL.revokeObjectURL(state.activeProofBlobUrl);
      state.activeProofBlobUrl = null;
    }
    state.reviewingOrder = null;
    reviewModal.hidden = true;
    reviewProofImg.src = '';
    reviewNoteInput.value = '';
  }

  async function submitVerification(decision) {
    if (!state.reviewingOrder) return;
    approveBtn.disabled = true;
    rejectBtn.disabled = true;
    showAlert('', '');
    try {
      const res = await auth.authFetch(`/api/admin/orders/${encodeURIComponent(state.reviewingOrder.reference)}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, note: reviewNoteInput.value.trim() })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Unable to update payment verification.');
      showAlert('success', `Order #${data.order.reference} marked as ${data.order.paymentStatus} (Proof: ${data.order.proofStatus}).`);
      closeReviewModal();
      await Promise.all([loadDashboardData(), loadNotifications(), loadOrdersAndUsers()]);
      renderCurrentRoute();
    } catch (error) {
      showAlert('error', error.message || 'Verification failed.');
      approveBtn.disabled = false;
      rejectBtn.disabled = false;
    }
  }

  async function handleLogout() {
    await auth.logout();
    window.location.replace('/signin/');
  }

  function applyRouteFromHash() {
    const parsed = parseHashRoute();
    state.route = parsed.key;
    state.routeParams = parsed.params;
    if (parsed.params.status) state.orderStatusFilter = String(parsed.params.status).toUpperCase();
    if (parsed.params.q !== undefined) {
      state.searchQuery = parsed.params.q;
      if (searchInput) searchInput.value = parsed.params.q;
    }
    renderCurrentRoute();
    closeMobileSidebar();
  }

  // Event Wiring
  collapseBtn?.addEventListener('click', toggleCollapsedSidebar);
  mobileOpenBtn?.addEventListener('click', openMobileSidebar);
  mobileCloseBtn?.addEventListener('click', closeMobileSidebar);
  backdrop?.addEventListener('click', closeMobileSidebar);

  notifBtn?.addEventListener('click', e => {
    e.stopPropagation();
    profileDropdown.hidden = true;
    notifDropdown.hidden = !notifDropdown.hidden;
    notifBtn.setAttribute('aria-expanded', String(!notifDropdown.hidden));
  });

  notifRefreshBtn?.addEventListener('click', async e => {
    e.stopPropagation();
    await loadNotifications();
  });

  profileBtn?.addEventListener('click', e => {
    e.stopPropagation();
    notifDropdown.hidden = true;
    profileDropdown.hidden = !profileDropdown.hidden;
    profileBtn.setAttribute('aria-expanded', String(!profileDropdown.hidden));
  });

  logoutBtn?.addEventListener('click', handleLogout);

  searchForm?.addEventListener('submit', e => {
    e.preventDefault();
    state.searchQuery = searchInput.value.trim();
    window.location.hash = `#/orders?q=${encodeURIComponent(state.searchQuery)}`;
  });

  document.addEventListener('click', async e => {
    if (!e.target.closest('.ad-dropdown-wrap')) {
      notifDropdown.hidden = true;
      profileDropdown.hidden = true;
    }

    const logoutEl = e.target.closest('[data-admin-action="logout"]');
    if (logoutEl) {
      await handleLogout();
      return;
    }

    const presetBtn = e.target.closest('[data-date-preset]');
    if (presetBtn) {
      state.dateFilter = { range: presetBtn.dataset.datePreset, start: '', end: '' };
      showAlert('', '');
      try {
        await loadDashboardData();
        renderCurrentRoute();
      } catch (err) {
        showAlert('error', err.message);
      }
      return;
    }

    if (e.target.closest('#dashboard-refresh-btn')) {
      await Promise.all([loadDashboardData(), loadNotifications(), loadOrdersAndUsers()]);
      renderCurrentRoute();
      return;
    }

    if (e.target.closest('#orders-refresh-btn')) {
      await loadOrdersAndUsers();
      renderCurrentRoute();
      return;
    }

    const jumpStatus = e.target.closest('[data-jump-status]');
    if (jumpStatus) {
      state.orderStatusFilter = jumpStatus.dataset.jumpStatus;
      window.location.hash = `#/orders?status=${encodeURIComponent(state.orderStatusFilter)}`;
      return;
    }

    const ordersFilter = e.target.closest('[data-orders-filter]');
    if (ordersFilter) {
      state.orderStatusFilter = ordersFilter.dataset.ordersFilter;
      renderCurrentRoute();
      return;
    }

    const reviewBtn = e.target.closest('[data-review-order]');
    if (reviewBtn) {
      await openReviewModal(reviewBtn.dataset.reviewOrder);
      return;
    }

    const toggleUserBtn = e.target.closest('[data-toggle-status]');
    if (toggleUserBtn) {
      const userId = toggleUserBtn.dataset.toggleStatus;
      const status = toggleUserBtn.dataset.nextStatus;
      toggleUserBtn.disabled = true;
      showAlert('', '');
      try {
        const res = await auth.authFetch(`/api/admin/users/${encodeURIComponent(userId)}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.message || 'Unable to update user status.');
        showAlert('success', `Updated ${data.user.email} status to ${data.user.status}.`);
        await loadOrdersAndUsers();
        renderCurrentRoute();
      } catch (err) {
        showAlert('error', err.message || 'Failed to update user status.');
        toggleUserBtn.disabled = false;
      }
    }
  });

  document.addEventListener('submit', async e => {
    if (e.target.id === 'custom-date-form') {
      e.preventDefault();
      const start = document.getElementById('filter-start-date')?.value || '';
      const end = document.getElementById('filter-end-date')?.value || '';
      state.dateFilter = { range: 'custom', start, end };
      showAlert('', '');
      try {
        await loadDashboardData();
        renderCurrentRoute();
      } catch (err) {
        showAlert('error', err.message);
      }
    }
  });

  reviewClose?.addEventListener('click', closeReviewModal);
  reviewModal?.addEventListener('click', e => {
    if (e.target === reviewModal) closeReviewModal();
  });
  approveBtn?.addEventListener('click', () => submitVerification('approve'));
  rejectBtn?.addEventListener('click', () => submitVerification('reject'));

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      closeMobileSidebar();
      notifDropdown.hidden = true;
      profileDropdown.hidden = true;
      if (!reviewModal.hidden) closeReviewModal();
    }
  });

  window.addEventListener('hashchange', applyRouteFromHash);

  async function init() {
    state.currentAdmin = await auth.requirePageAuth({ requiredRole: 'administrator' });
    if (!state.currentAdmin) return;

    try {
      if (localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1') {
        shell.classList.add('is-collapsed');
      }
    } catch {}

    const initials = `${state.currentAdmin.firstName?.[0] || 'A'}${state.currentAdmin.lastName?.[0] || 'D'}`.toUpperCase();
    document.getElementById('sidebar-avatar').textContent = initials;
    document.getElementById('header-avatar').textContent = initials;
    document.getElementById('sidebar-user-name').textContent = `${state.currentAdmin.firstName} ${state.currentAdmin.lastName}`;
    document.getElementById('header-profile-name').textContent = state.currentAdmin.firstName;
    document.getElementById('dropdown-admin-email').textContent = state.currentAdmin.email;

    shell.hidden = false;
    await Promise.all([loadDashboardData(), loadNotifications(), loadOrdersAndUsers()]);
    applyRouteFromHash();
  }

  init();
})();
