(() => {
  const auth = window.DVTCHAuth;
  if (!auth) return;

  const root = document.getElementById('account-root');
  const greeting = document.getElementById('account-greeting');
  const roleBadge = document.getElementById('account-role-badge');
  const profileEl = document.getElementById('profile-details');
  const ordersEl = document.getElementById('orders-list');
  const ordersCountEl = document.getElementById('orders-count-badge');
  const adminLink = document.getElementById('admin-console-link');
  const logoutBtn = document.getElementById('logout-btn');
  const alertBox = document.getElementById('account-alert');
  const alertText = document.getElementById('account-alert-text');

  const esc = v =>
    String(v ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const formatEGP = v => `${Number(v || 0).toLocaleString('en-US')} EGP`;

  function showBanner(kind, message) {
    if (!alertBox || !alertText) return;
    alertBox.hidden = !message;
    alertBox.className = `auth-alert ${kind === 'success' ? 'is-success' : 'is-error'}`;
    alertText.textContent = message || '';
  }

  async function init() {
    const user = await auth.requirePageAuth();
    if (!user) return;

    root.hidden = false;
    const params = new URLSearchParams(window.location.search);
    if (params.get('forbidden') === '1') {
      showBanner('error', 'Administrator access is required to view that page.');
    }

    greeting.textContent = `Welcome, ${user.firstName} ${user.lastName}`;
    const isAdmin = Array.isArray(user.roles) && user.roles.includes('administrator');
    roleBadge.textContent = isAdmin ? 'Administrator' : 'Customer';
    roleBadge.classList.toggle('is-admin', isAdmin);
    if (adminLink) adminLink.hidden = !isAdmin;

    const meRes = await auth.authFetch('/api/account/profile');
    const meData = meRes.ok ? await meRes.json() : { user };
    const profile = meData.user || user;

    profileEl.innerHTML = `
      <div class="acct-kv"><small>Full Name</small><strong>${esc(profile.firstName)} ${esc(profile.lastName)}</strong></div>
      <div class="acct-kv"><small>Email Address</small><strong>${esc(profile.email)}</strong></div>
      <div class="acct-kv"><small>Mobile (Egypt)</small><strong>${esc(profile.phone || 'Not provided')}</strong></div>
      <div class="acct-kv"><small>Account Status</small><strong style="text-transform:capitalize">${esc(profile.status)}</strong></div>
    `;

    const ordRes = await auth.authFetch('/api/account/orders');
    const ordData = ordRes.ok ? await ordRes.json() : { orders: [] };
    const orders = Array.isArray(ordData.orders) ? ordData.orders : [];

    ordersCountEl.textContent = `${orders.length} ${orders.length === 1 ? 'Order' : 'Orders'}`;
    if (!orders.length) {
      ordersEl.innerHTML = `
        <div class="acct-kv">
          <strong>No orders linked to this account yet.</strong>
          <p style="margin:6px 0 14px;color:var(--au-muted);font-size:0.9rem">Explore Drop 01 hoodies and complete checkout while signed in to track orders here.</p>
          <a class="acct-btn-outline" href="/creative/#studio-product">Shop Drop 01 →</a>
        </div>
      `;
    } else {
      ordersEl.innerHTML = orders
        .map(
          order => `
          <article class="acct-order-row">
            <div>
              <strong style="display:block;font-family:var(--au-font-mono);font-size:0.9rem">#${esc(order.reference)}</strong>
              <span style="font-size:0.86rem;color:var(--au-muted)">${esc(new Date(order.createdAt).toLocaleDateString('en-EG', { dateStyle: 'medium' }))} · ${order.items.length} item(s)</span>
            </div>
            <div style="display:flex;align-items:center;gap:12px">
              <span class="acct-role-pill ${order.status === 'successful' ? 'is-active' : order.status === 'failed' ? 'is-disabled' : ''}">${esc(order.status)}</span>
              <strong>${formatEGP(order.pricing?.total)}</strong>
              <a class="acct-mini-btn" style="text-decoration:none" href="/payment-result.html?ref=${encodeURIComponent(order.reference)}">View</a>
            </div>
          </article>`
        )
        .join('');
    }
  }

  logoutBtn?.addEventListener('click', async () => {
    logoutBtn.disabled = true;
    logoutBtn.textContent = 'Signing Out…';
    await auth.logout();
    window.location.replace('/signin/');
  });

  init();
})();
