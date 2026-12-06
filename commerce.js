(() => {
  const cfg = window.DVTCH_CONFIG;
  if (!cfg) {
    console.error('DVTCH_CONFIG is missing. Ensure config/store-config.js is loaded before commerce.js.');
    return;
  }

  const CART_KEY = 'dvtch-cart';
  const CHECKOUT_URL = '/checkout/';
  const { product, pricing, policies, brand } = cfg;

  const esc = value =>
    String(value ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

  const formatEGP = value => `${Number(value).toLocaleString('en-US')} EGP`;

  const getColor = colorIdOrName =>
    product.colors.find(
      c => c.id === String(colorIdOrName || '').toLowerCase() || c.name.toLowerCase() === String(colorIdOrName || '').toLowerCase()
    ) || product.colors[0];

  function loadCart() {
    try {
      const raw = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
      if (!Array.isArray(raw)) return [];
      return raw
        .filter(line => line && line.id === product.id)
        .map(line => {
          const colorObj = getColor(line.colorId || line.color);
          const size = product.sizes.includes(line.size) ? line.size : product.sizes[1];
          const quantity = Math.max(1, Math.min(10, Number.parseInt(line.quantity, 10) || 1));
          return {
            id: product.id,
            name: product.name,
            colorId: colorObj.id,
            color: colorObj.name,
            displayName: colorObj.displayName,
            size,
            quantity,
            originalPrice: pricing.originalPrice,
            price: pricing.finalPrice,
            image: colorObj.images[0].src
          };
        });
    } catch {
      return [];
    }
  }

  let cart = loadCart();
  const state = {
    selectedColorId: product.colors[0].id,
    selectedSize: 'M'
  };

  function saveCart() {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
  }

  function showToast(message) {
    let toast = document.querySelector('.ec-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'ec-toast';
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');
      document.body.append(toast);
    }
    toast.textContent = message;
    toast.classList.add('is-visible');
    window.clearTimeout(showToast._timer);
    showToast._timer = window.setTimeout(() => toast.classList.remove('is-visible'), 2400);
  }

  function icons(name) {
    const map = {
      shield: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>',
      truck: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M1 3h15v13H1z"/><path d="M16 8h4l3 3v5h-7z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>',
      eye: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
      refresh: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M21 2v6h-6"/><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M3 22v-6h6"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/></svg>',
      zoom: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/><path d="M11 8v6M8 11h6"/></svg>',
      menu: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M3 12h18M3 18h18"/></svg>'
    };
    return map[name] || '';
  }

  // Reusable multi-image interactive product studio controller
  function mountProductExperience(container, { initialColorId, isModal = false } = {}) {
    if (!container) return;
    let colorObj = getColor(initialColorId || state.selectedColorId);
    let size = state.selectedSize;
    let imageIndex = 0;

    function buildMarkup() {
      const images = colorObj.images;
      const current = images[imageIndex] || images[0];
      return `
        <div class="gallery-stage-wrap">
          <div class="gallery-main-frame" data-gallery-swipe>
            <div class="gallery-top-badges">
              <span class="ec-badge ec-badge-discount">-${pricing.discountPercent}% OFF · Save ${formatEGP(pricing.savingsPerUnit)}</span>
              <span class="ec-badge ec-badge-angle" data-angle-label>${esc(current.label)}</span>
            </div>
            <img class="gallery-main-img" src="${esc(current.src)}" alt="${esc(current.alt)}" />
            <button type="button" class="gallery-nav-btn gallery-nav-prev" data-gallery-prev aria-label="Previous image">‹</button>
            <button type="button" class="gallery-nav-btn gallery-nav-next" data-gallery-next aria-label="Next image">›</button>
            <div class="gallery-bottom-bar">
              <span class="gallery-counter" data-gallery-counter>${String(imageIndex + 1).padStart(2, '0')} / ${String(images.length).padStart(2, '0')}</span>
              <button type="button" class="gallery-zoom-hint" data-gallery-zoom aria-label="Zoom image">${icons('zoom')} Zoom</button>
            </div>
          </div>
          <div class="gallery-thumbs" role="listbox" aria-label="${esc(colorObj.name)} gallery thumbnails">
            ${images
              .map(
                (img, idx) => `
              <button type="button" class="gallery-thumb ${idx === imageIndex ? 'is-active' : ''}" data-thumb-idx="${idx}" aria-label="View ${esc(img.label)}" aria-selected="${idx === imageIndex}">
                <img src="${esc(img.src)}" alt="${esc(img.alt)}" loading="lazy" />
              </button>`
              )
              .join('')}
          </div>
        </div>
        <div class="studio-info-panel">
          <p class="studio-eyebrow">${esc(product.eyebrow)}</p>
          <h2 class="studio-title">${esc(product.name)}</h2>
          <p class="studio-subtitle">${esc(product.subtitle)}</p>

          <div class="pricing-box">
            <div class="pricing-main-row">
              <strong class="price-final">${formatEGP(pricing.finalPrice)}</strong>
              <del class="price-original">${formatEGP(pricing.originalPrice)}</del>
              <span class="price-discount-pill">-${pricing.discountPercent}% OFF</span>
            </div>
            <div class="pricing-delivery-line">
              <span>Nationwide Egypt Delivery: <strong>${formatEGP(pricing.deliveryFee)}</strong></span>
              <span>Total with delivery: <strong>${formatEGP(pricing.singleItemTotal)}</strong></span>
            </div>
          </div>

          <p class="studio-description">${esc(product.description)}</p>

          <div class="control-group">
            <div class="control-head">
              <label>Color: <strong data-selected-color-name>${esc(colorObj.name)}</strong></label>
              <span data-selected-color-badge>${esc(colorObj.displayName)} · ${colorObj.images.length} photos</span>
            </div>
            <div class="color-pills" role="radiogroup" aria-label="Select hoodie color">
              ${product.colors
                .map(
                  c => `
                <button type="button" class="color-pill ${c.id === colorObj.id ? 'is-selected' : ''}" data-color-id="${esc(c.id)}" role="radio" aria-checked="${c.id === colorObj.id}">
                  <span class="color-dot" style="background:${esc(c.swatch)};border-color:${esc(c.swatchBorder)}"></span>
                  <span class="color-pill-meta">
                    <span class="color-pill-name">${esc(c.name)}</span>
                    <span class="color-pill-count">${c.images.length} views</span>
                  </span>
                </button>`
                )
                .join('')}
            </div>
            <p class="tone-note" data-tone-note>${esc(colorObj.toneNote)}</p>
          </div>

          <div class="control-group">
            <div class="control-head">
              <label>Size: <strong data-selected-size>${esc(size)}</strong></label>
              <button type="button" class="size-guide-trigger" data-open-size-guide>Size Guide (cm)</button>
            </div>
            <div class="size-pills" role="radiogroup" aria-label="Select size">
              ${product.sizes
                .map(
                  s => `
                <button type="button" class="size-pill ${s === size ? 'is-selected' : ''}" data-size-value="${esc(s)}" role="radio" aria-checked="${s === size}">${esc(s)}</button>`
                )
                .join('')}
            </div>
          </div>

          <div class="cta-stack">
            <button type="button" class="ec-btn ec-btn-primary" data-action-add>
              <span>Add to Bag</span>
              <strong>${formatEGP(pricing.finalPrice)} →</strong>
            </button>
            <button type="button" class="ec-btn ec-btn-ghost" data-action-buy>
              <span>Buy Now · Nationwide Delivery</span>
              <strong>${formatEGP(pricing.singleItemTotal)} →</strong>
            </button>
          </div>

          <ul class="studio-highlights stagger-group">
            ${product.highlights.map((h, i) => `<li class="stagger-item" style="--stagger-index:${i}">${esc(h)}</li>`).join('')}
          </ul>

          <div class="mini-trust-strip">
            <div class="mini-trust-pill">COD · InstaPay<br/>Mobile Wallet</div>
            <div class="mini-trust-pill">20 EGP Flat<br/>All 27 Governorates</div>
            <div class="mini-trust-pill">Inspection<br/>Per Delivery Policy</div>
          </div>
        </div>
      `;
    }

    function updateStageImage(nextIdx) {
      const images = colorObj.images;
      imageIndex = (nextIdx + images.length) % images.length;
      const current = images[imageIndex];
      const imgEl = container.querySelector('.gallery-main-img');
      const labelEl = container.querySelector('[data-angle-label]');
      const counterEl = container.querySelector('[data-gallery-counter]');
      if (imgEl) {
        imgEl.classList.add('is-switching');
        window.setTimeout(() => {
          imgEl.src = current.src;
          imgEl.alt = current.alt;
          imgEl.classList.remove('is-switching');
        }, 120);
      }
      if (labelEl) labelEl.textContent = current.label;
      if (counterEl) counterEl.textContent = `${String(imageIndex + 1).padStart(2, '0')} / ${String(images.length).padStart(2, '0')}`;
      container.querySelectorAll('.gallery-thumb').forEach((btn, idx) => {
        const active = idx === imageIndex;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', String(active));
      });
    }

    function selectColor(nextColorId) {
      colorObj = getColor(nextColorId);
      imageIndex = 0;
      if (!isModal) state.selectedColorId = colorObj.id;
      renderWidget();
    }

    function renderWidget() {
      if (isModal) {
        container.innerHTML =
          '<button type="button" class="icon-button close-product" aria-label="Close product modal">×</button>' +
          buildMarkup();
        container.querySelectorAll('.stagger-group').forEach(g => g.classList.add('is-revealed'));
      } else {
        container.innerHTML = `<div class="dvtch-studio-shell">${buildMarkup()}</div>`;
        observeStaggerGroups(container);
      }
    }

    let touchStartX = 0;
    container.addEventListener('touchstart', e => {
      if (e.target.closest('[data-gallery-swipe]')) touchStartX = e.changedTouches[0].clientX;
    }, { passive: true });
    container.addEventListener('touchend', e => {
      if (!touchStartX || !e.target.closest('[data-gallery-swipe]')) return;
      const delta = e.changedTouches[0].clientX - touchStartX;
      touchStartX = 0;
      if (Math.abs(delta) > 40) updateStageImage(imageIndex + (delta < 0 ? 1 : -1));
    }, { passive: true });

    container.addEventListener('click', e => {
      const colorBtn = e.target.closest('[data-color-id]');
      if (colorBtn) {
        selectColor(colorBtn.dataset.colorId);
        return;
      }
      const sizeBtn = e.target.closest('[data-size-value]');
      if (sizeBtn) {
        size = sizeBtn.dataset.sizeValue;
        if (!isModal) state.selectedSize = size;
        container.querySelectorAll('[data-size-value]').forEach(el => {
          const active = el.dataset.sizeValue === size;
          el.classList.toggle('is-selected', active);
          el.setAttribute('aria-checked', String(active));
        });
        const sizeLabel = container.querySelector('[data-selected-size]');
        if (sizeLabel) sizeLabel.textContent = size;
        return;
      }
      const thumbBtn = e.target.closest('[data-thumb-idx]');
      if (thumbBtn) {
        updateStageImage(Number(thumbBtn.dataset.thumbIdx));
        return;
      }
      if (e.target.closest('[data-gallery-prev]')) {
        updateStageImage(imageIndex - 1);
        return;
      }
      if (e.target.closest('[data-gallery-next]')) {
        updateStageImage(imageIndex + 1);
        return;
      }
      if (e.target.closest('[data-gallery-zoom]') || e.target.classList.contains('gallery-main-img')) {
        const current = colorObj.images[imageIndex];
        openLightbox(current.src, current.alt, `${colorObj.displayName} — ${current.label}`);
        return;
      }
      if (e.target.closest('[data-open-size-guide]')) {
        openSizeGuide();
        return;
      }
      if (e.target.closest('[data-action-add]')) {
        addToCart(colorObj, size, { openDrawer: true });
        return;
      }
      if (e.target.closest('[data-action-buy]')) {
        addToCart(colorObj, size, { openDrawer: false });
        window.location.assign(CHECKOUT_URL);
      }
    });

    renderWidget();
    return { selectColor };
  }

  function observeStaggerGroups(root = document) {
    const groups = root.querySelectorAll('.stagger-group:not(.is-revealed)');
    if (!groups.length) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || !('IntersectionObserver' in window)) {
      groups.forEach(g => g.classList.add('is-revealed'));
      return;
    }
    const observer = new IntersectionObserver(
      entries => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            window.requestAnimationFrame(() => entry.target.classList.add('is-revealed'));
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -20px' }
    );
    groups.forEach(g => observer.observe(g));
  }

  // Render inline studio mount if present on the storefront
  const inlineStudioMount = document.querySelector('[data-dvtch-studio]');
  const inlineController = inlineStudioMount ? mountProductExperience(inlineStudioMount, { isModal: false }) : null;

  // Render 4-Colorway showcase grid if present
  const colorwayMount = document.querySelector('[data-dvtch-colorways]');
  if (colorwayMount) {
    colorwayMount.classList.add('stagger-group');
    colorwayMount.innerHTML = product.colors
      .map(
        (c, idx) => `
      <article class="colorway-card stagger-item" style="--stagger-index:${idx}" data-colorway-card="${esc(c.id)}">
        <div class="colorway-media">
          <img src="${esc(c.images[0].src)}" alt="${esc(c.images[0].alt)}" loading="lazy" />
          <span class="colorway-media-tag">${esc(c.badge)} · ${c.images.length} Photos</span>
          <button type="button" class="colorway-quick-btn" data-quick-view="${esc(c.id)}" aria-label="Inspect ${esc(c.name)} gallery">+</button>
        </div>
        <div class="colorway-body">
          <div class="colorway-title-row">
            <h3>${esc(c.displayName)}</h3>
            <span class="colorway-swatch" style="background:${esc(c.swatch)};border-color:${esc(c.swatchBorder)}" title="${esc(c.name)}"></span>
          </div>
          <div class="colorway-price-row">
            <strong>${formatEGP(pricing.finalPrice)}</strong>
            <del>${formatEGP(pricing.originalPrice)}</del>
            <span class="save-tag">-${pricing.discountPercent}%</span>
          </div>
        </div>
      </article>`
      )
      .join('');
    observeStaggerGroups(colorwayMount.parentElement || document);
  }

  // Render Trust & Configurable Policies section if mount exists
  const trustMount = document.querySelector('[data-dvtch-trust]');
  if (trustMount) {
    trustMount.innerHTML = `
      <div class="trust-inner">
        <div class="trust-head">
          <div>
            <p class="studio-eyebrow">Shop With Confidence</p>
            <h2>Nationwide Egypt Delivery,<br/>Built for Clarity.</h2>
          </div>
          <a class="ec-btn ec-btn-ghost" style="width:auto" href="${CHECKOUT_URL}">Go to Checkout <span>→</span></a>
        </div>
        <div class="trust-grid stagger-group">
          ${policies.trustHighlights
            .map(
              (item, idx) => `
            <article class="trust-card stagger-item" style="--stagger-index:${idx}">
              <div class="trust-icon">${icons(item.icon)}</div>
              <h3>${esc(item.title)}</h3>
              <p>${esc(item.summary)}</p>
            </article>`
            )
            .join('')}
        </div>
        <div class="policy-tabs-wrap">
          <div class="policy-tab-buttons" role="tablist" aria-label="Store Policies">
            <button type="button" class="policy-tab-btn is-active" data-policy-tab="delivery" role="tab" aria-selected="true">Delivery &amp; Inspection</button>
            <button type="button" class="policy-tab-btn" data-policy-tab="returns" role="tab" aria-selected="false">Return &amp; Exchange</button>
            <button type="button" class="policy-tab-btn" data-policy-tab="support" role="tab" aria-selected="false">Customer Support</button>
          </div>
          <div class="policy-panel" data-policy-panel="delivery">
            <h3>${esc(policies.deliveryPolicy.heading)}</h3>
            <div class="policy-summary-callout">
              <p><strong>${esc(policies.deliveryPolicy.feeLabel)}.</strong> ${esc(policies.deliveryPolicy.estimatedWindow)}</p>
              <p>${esc(policies.deliveryPolicy.inspectionClause)}</p>
            </div>
            <ul class="policy-list stagger-group">
              ${policies.deliveryPolicy.points.map((pt, idx) => `<li class="stagger-item" style="--stagger-index:${idx}">${esc(pt)}</li>`).join('')}
            </ul>
          </div>
          <div class="policy-panel" data-policy-panel="returns" hidden>
            <h3>${esc(policies.returnExchangePolicy.heading)}</h3>
            <div class="policy-summary-callout">
              <p>${esc(policies.returnExchangePolicy.configurableNote)}</p>
            </div>
            <ul class="policy-list stagger-group">
              ${policies.returnExchangePolicy.points.map((pt, idx) => `<li class="stagger-item" style="--stagger-index:${idx}">${esc(pt)}</li>`).join('')}
            </ul>
          </div>
          <div class="policy-panel" data-policy-panel="support" hidden>
            <h3>${esc(policies.support.heading)}</h3>
            <div class="policy-summary-callout">
              <p>${esc(policies.support.responseTarget)}</p>
            </div>
            <div class="support-grid stagger-group">
              <div class="support-box stagger-item" style="--stagger-index:0"><small>Support Hours</small><strong>${esc(policies.support.availability)}</strong></div>
              <div class="support-box stagger-item" style="--stagger-index:1"><small>Email</small><a href="mailto:${esc(policies.support.email)}">${esc(policies.support.email)}</a></div>
              <div class="support-box stagger-item" style="--stagger-index:2"><small>Official Channels</small><div style="display:flex;gap:12px;flex-wrap:wrap">${policies.support.social
                .map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.label)} ↗</a>`)
                .join('')}</div></div>
            </div>
          </div>
        </div>
      </div>
    `;

    observeStaggerGroups(trustMount);

    trustMount.addEventListener('click', e => {
      const tab = e.target.closest('[data-policy-tab]');
      if (!tab) return;
      const key = tab.dataset.policyTab;
      trustMount.querySelectorAll('[data-policy-tab]').forEach(btn => {
        const active = btn.dataset.policyTab === key;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', String(active));
      });
      trustMount.querySelectorAll('[data-policy-panel]').forEach(panel => {
        const isMatch = panel.dataset.policyPanel === key;
        panel.hidden = !isMatch;
        if (isMatch) {
          panel.querySelectorAll('.stagger-group').forEach(group => {
            group.classList.remove('is-revealed');
            void group.offsetWidth;
            window.requestAnimationFrame(() => group.classList.add('is-revealed'));
          });
        }
      });
    });
  }

  // Inject shared Cart Drawer, Quick-View Product Modal, Info Modal, and Mobile Nav Drawer
  const header = document.querySelector('.site-header');
  if (header) {
    const bagBtn = header.querySelector('.bag');
    if (bagBtn && !header.querySelector('.header-actions')) {
      const actions = document.createElement('div');
      actions.className = 'header-actions';
      bagBtn.parentNode.insertBefore(actions, bagBtn);
      actions.append(bagBtn);
      const menuBtn = document.createElement('button');
      menuBtn.type = 'button';
      menuBtn.className = 'mobile-menu-btn';
      menuBtn.setAttribute('aria-label', 'Open navigation menu');
      menuBtn.innerHTML = icons('menu');
      actions.append(menuBtn);
    }
    window.addEventListener(
      'scroll',
      () => header.classList.toggle('is-scrolled', window.scrollY > 18),
      { passive: true }
    );
  }

  const navLinksHtml = Array.from(document.querySelectorAll('.site-header nav a'))
    .map(a => `<a href="${esc(a.getAttribute('href') || '#')}">${esc(a.textContent)}</a>`)
    .join('');

  const shell = document.createElement('div');
  shell.innerHTML = `
    <div class="commerce-layer" aria-hidden="true"></div>
    <nav class="mobile-nav-drawer" aria-label="Mobile navigation" aria-hidden="true">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <strong style="font-family:var(--ec-font-mono);font-size:12px;letter-spacing:.12em;text-transform:uppercase">${esc(brand.name)} MENU</strong>
        <button type="button" class="icon-button close-commerce" aria-label="Close menu">×</button>
      </div>
      ${navLinksHtml}
      <a href="${CHECKOUT_URL}">Checkout (${formatEGP(pricing.singleItemTotal)})</a>
      <div class="drawer-meta">${esc(brand.fullName)} · Nationwide Egypt Delivery 20 EGP</div>
    </nav>
    <aside class="cart-drawer" aria-label="Shopping bag" aria-hidden="true">
      <div class="drawer-head">
        <div>
          <p class="studio-eyebrow" style="margin:0">Your Selection</p>
          <h2>Bag (<span class="cart-count">0</span>)</h2>
        </div>
        <button type="button" class="icon-button close-commerce" aria-label="Close bag">×</button>
      </div>
      <div class="cart-items"></div>
      <div class="cart-empty">
        <p>Your bag is currently empty. Choose one of our four hoodie colorways to begin.</p>
        <button type="button" class="ec-btn ec-btn-primary close-commerce">Explore Colorways <span>→</span></button>
      </div>
      <div class="cart-total">
        <div class="cart-summary-row"><span>Original Value</span><del class="cart-original-sub">0 EGP</del></div>
        <div class="cart-summary-row"><span>25% Launch Discount</span><strong class="savings cart-savings">-0 EGP</strong></div>
        <div class="cart-summary-row"><span>Subtotal</span><strong class="cart-subtotal">0 EGP</strong></div>
        <div class="cart-summary-row"><span>Nationwide Egypt Delivery</span><strong>${formatEGP(pricing.deliveryFee)}</strong></div>
        <div class="cart-summary-row total"><span>Total</span><strong class="cart-grand-total">0 EGP</strong></div>
        <a class="ec-btn ec-btn-accent" href="${CHECKOUT_URL}"><span>Proceed to Secure Checkout</span><strong>→</strong></a>
      </div>
    </aside>
    <section class="product-modal" role="dialog" aria-modal="true" aria-label="Product quick view" aria-hidden="true">
      <div class="product-dialog"></div>
    </section>
    <section class="info-modal" role="dialog" aria-modal="true" aria-label="Information dialog" aria-hidden="true">
      <div class="info-dialog"></div>
    </section>
  `;
  document.body.append(shell);

  const layer = shell.querySelector('.commerce-layer');
  const mobileDrawer = shell.querySelector('.mobile-nav-drawer');
  const cartDrawer = shell.querySelector('.cart-drawer');
  const productModal = shell.querySelector('.product-modal');
  const productDialog = shell.querySelector('.product-dialog');
  const infoModal = shell.querySelector('.info-modal');
  const infoDialog = shell.querySelector('.info-dialog');

  function closeAll() {
    [mobileDrawer, cartDrawer, productModal, infoModal].forEach(el => {
      el.classList.remove('is-open');
      el.setAttribute('aria-hidden', 'true');
    });
    layer.classList.remove('is-active');
    document.body.classList.remove('commerce-open');
  }

  function showOverlay(target) {
    closeAll();
    target.classList.add('is-open');
    target.setAttribute('aria-hidden', 'false');
    layer.classList.add('is-active');
    document.body.classList.add('commerce-open');
  }

  function renderCart() {
    const count = cart.reduce((sum, line) => sum + line.quantity, 0);
    const originalSub = cart.reduce((sum, line) => sum + pricing.originalPrice * line.quantity, 0);
    const subtotal = cart.reduce((sum, line) => sum + pricing.finalPrice * line.quantity, 0);
    const savings = originalSub - subtotal;
    const delivery = count > 0 ? pricing.deliveryFee : 0;
    const grandTotal = subtotal + delivery;

    document.querySelectorAll('.cart-count, .bag span').forEach(el => {
      el.textContent = count;
    });
    cartDrawer.querySelector('.cart-original-sub').textContent = formatEGP(originalSub);
    cartDrawer.querySelector('.cart-savings').textContent = `-${formatEGP(savings)}`;
    cartDrawer.querySelector('.cart-subtotal').textContent = formatEGP(subtotal);
    cartDrawer.querySelector('.cart-grand-total').textContent = formatEGP(grandTotal);

    cartDrawer.querySelector('.cart-items').innerHTML = cart
      .map(
        (line, idx) => `
      <article class="cart-line">
        <img src="${esc(line.image)}" alt="${esc(line.name)} in ${esc(line.color)}" />
        <div>
          <h3>${esc(line.name)}</h3>
          <p>${esc(line.displayName)} · Size ${esc(line.size)}</p>
          <div class="cart-line-prices">
            <strong>${formatEGP(line.price)}</strong>
            <del>${formatEGP(line.originalPrice)}</del>
          </div>
          <div class="quantity">
            <button type="button" data-qty="${idx}" data-change="-1" aria-label="Decrease quantity">−</button>
            <span>${line.quantity}</span>
            <button type="button" data-qty="${idx}" data-change="1" aria-label="Increase quantity">+</button>
          </div>
        </div>
        <button type="button" class="remove" data-remove="${idx}" aria-label="Remove item">×</button>
      </article>`
      )
      .join('');

    cartDrawer.querySelector('.cart-empty').hidden = cart.length > 0;
    cartDrawer.querySelector('.cart-total').hidden = cart.length === 0;
    saveCart();
  }

  function addToCart(colorObj, size, { openDrawer = true } = {}) {
    const chosenColor = getColor(colorObj?.id || colorObj);
    const chosenSize = product.sizes.includes(size) ? size : 'M';
    const existing = cart.find(line => line.colorId === chosenColor.id && line.size === chosenSize);
    if (existing) {
      existing.quantity = Math.min(10, existing.quantity + 1);
    } else {
      cart.push({
        id: product.id,
        name: product.name,
        colorId: chosenColor.id,
        color: chosenColor.name,
        displayName: chosenColor.displayName,
        size: chosenSize,
        quantity: 1,
        originalPrice: pricing.originalPrice,
        price: pricing.finalPrice,
        image: chosenColor.images[0].src
      });
    }
    renderCart();
    if (openDrawer) {
      showOverlay(cartDrawer);
    }
    showToast(`Added ${chosenColor.name} (${chosenSize}) to bag`);
  }

  function openQuickView(colorId) {
    productDialog.className = 'product-dialog';
    mountProductExperience(productDialog, { initialColorId: colorId, isModal: true });
    showOverlay(productModal);
  }

  function openSizeGuide() {
    infoDialog.className = 'info-dialog';
    infoDialog.innerHTML = `
      <button type="button" class="icon-button close-commerce" aria-label="Close size guide">×</button>
      <p class="studio-eyebrow">Measurements</p>
      <h2 style="margin:0 0 8px">Hoodie Size Guide</h2>
      <p style="margin:0;color:var(--ec-muted)">Relaxed boxy fit. Choose your usual size or size up for an oversized drape.</p>
      <table class="size-table">
        <thead><tr><th>Size</th><th>Chest</th><th>Length</th><th>Shoulder</th></tr></thead>
        <tbody>
          ${product.sizeGuide
            .map(row => `<tr><td><strong>${esc(row.size)}</strong></td><td>${esc(row.chest)}</td><td>${esc(row.length)}</td><td>${esc(row.shoulder)}</td></tr>`)
            .join('')}
        </tbody>
      </table>
    `;
    showOverlay(infoModal);
  }

  function openLightbox(src, alt, caption) {
    infoDialog.className = 'info-dialog lightbox-dialog';
    infoDialog.innerHTML = `
      <button type="button" class="icon-button close-commerce" aria-label="Close zoom preview">×</button>
      <img src="${esc(src)}" alt="${esc(alt)}" />
      <p style="margin:12px 4px 4px;font:12px/1.4 var(--ec-font-mono);color:#ddd">${esc(caption)}</p>
    `;
    showOverlay(infoModal);
  }

  // Global event delegation
  document.addEventListener('click', e => {
    if (e.target.closest('.bag')) {
      showOverlay(cartDrawer);
      return;
    }
    if (e.target.closest('.mobile-menu-btn')) {
      showOverlay(mobileDrawer);
      return;
    }
    if (e.target === layer || e.target.closest('.close-commerce') || e.target.closest('.close-product')) {
      closeAll();
      return;
    }
    if (e.target.closest('.mobile-nav-drawer a')) {
      closeAll();
      return;
    }
    const quickBtn = e.target.closest('[data-quick-view]');
    if (quickBtn) {
      openQuickView(quickBtn.dataset.quickView);
      return;
    }
    const colorwayCard = e.target.closest('[data-colorway-card]');
    if (colorwayCard && !e.target.closest('button')) {
      const colorId = colorwayCard.dataset.colorwayCard;
      if (inlineController && inlineStudioMount) {
        inlineController.selectColor(colorId);
        inlineStudioMount.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        openQuickView(colorId);
      }
      return;
    }
    const heroColorJump = e.target.closest('[data-jump-color]');
    if (heroColorJump) {
      const colorId = heroColorJump.dataset.jumpColor;
      if (inlineController && inlineStudioMount) {
        inlineController.selectColor(colorId);
        inlineStudioMount.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        openQuickView(colorId);
      }
      return;
    }
    const qtyBtn = e.target.closest('[data-qty]');
    if (qtyBtn) {
      const idx = Number(qtyBtn.dataset.qty);
      const delta = Number(qtyBtn.dataset.change);
      if (cart[idx]) {
        cart[idx].quantity += delta;
        if (cart[idx].quantity < 1) cart.splice(idx, 1);
        renderCart();
      }
      return;
    }
    const removeBtn = e.target.closest('[data-remove]');
    if (removeBtn) {
      cart.splice(Number(removeBtn.dataset.remove), 1);
      renderCart();
    }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeAll();
    if (!document.body.classList.contains('commerce-open') && inlineStudioMount) {
      if (e.key === 'ArrowRight') inlineStudioMount.querySelector('[data-gallery-next]')?.click();
      if (e.key === 'ArrowLeft') inlineStudioMount.querySelector('[data-gallery-prev]')?.click();
    }
  });

  renderCart();
})();
