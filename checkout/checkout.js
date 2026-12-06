(() => {
  const cfg = window.DVTCH_CONFIG;
  const txUI = window.DVTCHTransactionUI;
  if (!cfg || !txUI) return;

  const CART_KEY = 'dvtch-cart';
  const { product, pricing, governorates, paymentMethods, policies } = cfg;

  const esc = v =>
    String(v ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const formatEGP = v => `${Number(v || 0).toLocaleString('en-US')} EGP`;

  const getColor = id =>
    product.colors.find(c => c.id === String(id || '').toLowerCase() || c.name.toLowerCase() === String(id || '').toLowerCase()) ||
    product.colors[0];

  function loadCart() {
    try {
      const raw = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
      if (!Array.isArray(raw)) return [];
      return raw
        .filter(line => line && line.id === product.id)
        .map(line => {
          const colorObj = getColor(line.colorId || line.color);
          const size = product.sizes.includes(line.size) ? line.size : 'M';
          const quantity = Math.max(1, Math.min(10, Number.parseInt(line.quantity, 10) || 1));
          return {
            id: product.id,
            name: product.name,
            colorId: colorObj.id,
            color: colorObj.name,
            displayName: colorObj.displayName,
            swatch: colorObj.swatch,
            swatchBorder: colorObj.swatchBorder,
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
  let isSubmitting = false;
  let idempotencyKey = window.crypto?.randomUUID ? window.crypto.randomUUID() : `idem-${Date.now()}-${Math.random()}`;

  const form = document.getElementById('checkout-form');
  const governorateSelect = document.getElementById('governorate');
  const methodsMount = document.getElementById('payment-methods-mount');
  const walletPanel = document.getElementById('wallet-phone-panel');
  const summaryItemsEl = document.getElementById('summary-items');
  const summaryTotalsEl = document.getElementById('summary-totals');
  const submitBtn = document.getElementById('submit-payment-btn');
  const submitAmountEl = document.getElementById('submit-amount');
  const formAlert = document.getElementById('form-alert');
  const trustBox = document.getElementById('checkout-trust-box');
  const txOverlay = document.getElementById('tx-overlay');
  const txCard = document.getElementById('tx-card');

  function saveCart() {
    localStorage.setItem(
      CART_KEY,
      JSON.stringify(
        cart.map(line => ({
          id: line.id,
          name: line.name,
          colorId: line.colorId,
          color: line.color,
          displayName: line.displayName,
          size: line.size,
          quantity: line.quantity,
          originalPrice: pricing.originalPrice,
          price: pricing.finalPrice,
          image: line.image
        }))
      )
    );
  }

  function populateStaticControls() {
    governorateSelect.innerHTML =
      '<option value="">Select your governorate…</option>' +
      governorates.map(g => `<option value="${esc(g)}">${esc(g)} (20 EGP delivery)</option>`).join('');

    methodsMount.innerHTML = paymentMethods
      .map(
        (m, idx) => `
      <label class="co-method-card ${idx === 0 ? 'is-selected' : ''}" data-method-card="${esc(m.id)}">
        <input type="radio" name="paymentMethod" value="${esc(m.id)}" ${idx === 0 ? 'checked' : ''} />
        <div class="co-method-meta">
          <strong>${esc(m.label)}</strong>
          <span>${esc(m.sublabel)}</span>
        </div>
        <span class="co-method-badge">${esc(m.badge)}</span>
      </label>`
      )
      .join('');

    const coIcons = {
      shield: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>',
      truck: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M1 3h15v13H1z"/><path d="M16 8h4l3 3v5h-7z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>',
      eye: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
      refresh: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 2v6h-6"/><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M3 22v-6h6"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/></svg>'
    };

    trustBox.innerHTML = `
      <div class="co-trust-line" style="--stagger-index:0"><span class="co-trust-icon">${coIcons.shield}</span><div><strong>Paymob Verified Checkout:</strong> Orders confirm only after backend verification.</div></div>
      <div class="co-trust-line" style="--stagger-index:1"><span class="co-trust-icon">${coIcons.truck}</span><div><strong>20 EGP Nationwide Delivery:</strong> ${esc(policies.deliveryPolicy.estimatedWindow)}</div></div>
      <div class="co-trust-line" style="--stagger-index:2"><span class="co-trust-icon">${coIcons.eye}</span><div><strong>Inspection Policy:</strong> ${esc(policies.deliveryPolicy.inspectionClause)}</div></div>
      <div class="co-trust-line" style="--stagger-index:3"><span class="co-trust-icon">${coIcons.refresh}</span><div><strong>Return &amp; Exchange:</strong> ${esc(policies.returnExchangePolicy.points[0])}</div></div>
    `;
  }

  function renderSummary() {
    const units = cart.reduce((sum, l) => sum + l.quantity, 0);
    const origSub = pricing.originalPrice * units;
    const subtotal = pricing.finalPrice * units;
    const discount = origSub - subtotal;
    const delivery = units > 0 ? pricing.deliveryFee : 0;
    const total = subtotal + delivery;

    if (!cart.length) {
      summaryItemsEl.innerHTML = `
        <div class="co-quick-add">
          <strong style="font-size:.95rem">Your bag is empty — Quick Add DVTCH Hoodie</strong>
          <span style="font-size:.84rem;color:var(--co-muted)">Select a color to add Size M at 675 EGP (-25% off 900 EGP):</span>
          <div class="co-quick-colors">
            ${product.colors
              .map(
                c => `
              <button type="button" class="co-quick-btn" data-quick-add="${esc(c.id)}">
                <span class="co-swatch-dot" style="background:${esc(c.swatch)};border-color:${esc(c.swatchBorder)}"></span>
                <span>${esc(c.name)}</span>
              </button>`
              )
              .join('')}
          </div>
        </div>
      `;
    } else {
      summaryItemsEl.innerHTML = cart
        .map(
          (line, idx) => `
        <article class="co-item">
          <img src="${esc(line.image)}" alt="${esc(line.name)} in ${esc(line.color)}" />
          <div>
            <h3>${esc(line.name)}</h3>
            <div class="co-item-meta">
              <span class="co-swatch-dot" style="background:${esc(line.swatch)};border-color:${esc(line.swatchBorder)}"></span>
              <span>${esc(line.displayName)} · Size ${esc(line.size)}</span>
            </div>
            <div class="co-qty-row">
              <button type="button" data-qty="${idx}" data-delta="-1" aria-label="Decrease quantity">−</button>
              <span>${line.quantity}</span>
              <button type="button" data-qty="${idx}" data-delta="1" aria-label="Increase quantity">+</button>
            </div>
          </div>
          <div class="co-item-price">
            <strong>${formatEGP(line.price * line.quantity)}</strong>
            <del>${formatEGP(line.originalPrice * line.quantity)}</del>
            <button type="button" class="co-remove-btn" data-remove="${idx}">Remove</button>
          </div>
        </article>`
        )
        .join('');
    }

    summaryTotalsEl.innerHTML = `
      <div class="co-totals-row"><span>Original Price (${units} × ${formatEGP(pricing.originalPrice)})</span><del>${formatEGP(origSub)}</del></div>
      <div class="co-totals-row savings"><span>Discount (-${pricing.discountPercent}%)</span><strong>-${formatEGP(discount)}</strong></div>
      <div class="co-totals-row"><span>Discounted Subtotal</span><strong>${formatEGP(subtotal)}</strong></div>
      <div class="co-totals-row"><span>Nationwide Egypt Delivery</span><strong>${formatEGP(delivery)}</strong></div>
      <div class="co-totals-row grand"><span>Total</span><strong>${formatEGP(total)}</strong></div>
    `;

    submitAmountEl.textContent = units > 0 ? `${formatEGP(total)} →` : 'Add Item First';
    submitBtn.disabled = units === 0 || isSubmitting;
    saveCart();
  }

  function setFieldError(name, message) {
    const input = form.elements[name];
    const el = input instanceof Element ? input : input?.[0];
    const wrap = el?.closest?.('.co-field');
    const errEl = wrap?.querySelector('.co-field-err');
    if (wrap) wrap.classList.toggle('has-error', Boolean(message));
    if (errEl) errEl.textContent = message || '';
  }

  function validEgyptPhone(value) {
    const digits = String(value || '').trim().replace(/[\s\-()]/g, '');
    return /^(\+?20)?0?1[0125]\d{8}$/.test(digits);
  }

  function validateForm() {
    let valid = true;
    const data = Object.fromEntries(new FormData(form));
    const checks = [
      ['firstName', v => (String(v || '').trim().length >= 2 ? '' : 'Enter your first name.')],
      ['lastName', v => (String(v || '').trim().length >= 2 ? '' : 'Enter your last name.')],
      ['email', v => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '').trim()) ? '' : 'Enter a valid email address.')],
      ['phone', v => (validEgyptPhone(v) ? '' : 'Enter a valid 11-digit Egyptian mobile (010/011/012/015).')],
      ['governorate', v => (governorates.includes(v) ? '' : 'Please select your Egyptian governorate.')],
      ['city', v => (String(v || '').trim().length >= 2 ? '' : 'Enter your city or district.')],
      ['address', v => (String(v || '').trim().length >= 6 ? '' : 'Enter your full street delivery address.')]
    ];

    for (const [name, fn] of checks) {
      const msg = fn(data[name]);
      setFieldError(name, msg);
      if (msg) valid = false;
    }

    if (data.paymentMethod === 'wallet') {
      const walletMsg = validEgyptPhone(data.walletPhone)
        ? ''
        : 'Enter the Egyptian mobile wallet number (010/011/012/015).';
      setFieldError('walletPhone', walletMsg);
      if (walletMsg) valid = false;
    } else {
      setFieldError('walletPhone', '');
    }

    formAlert.hidden = valid;
    if (!valid) {
      formAlert.textContent = 'Please review the highlighted delivery and payment details before continuing.';
    }
    return { valid, data };
  }

  function openOverlay() {
    txOverlay.classList.add('is-open');
    txOverlay.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }

  function closeOverlay() {
    txOverlay.classList.remove('is-open');
    txOverlay.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  async function completeSandboxPayment(reference, sandboxToken, outcome) {
    txUI.render(txCard, {
      stage: 'processing',
      title: 'Verifying Paymob Sandbox Confirmation…',
      subtitle: 'Checking server HMAC signature before updating your order status.'
    });
    try {
      const res = await fetch('/api/payments/sandbox-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reference, sandboxToken, outcome })
      });
      const result = await res.json();
      if (!res.ok || !result.verified) {
        throw new Error(result.message || 'Verification failed.');
      }
      if (result.order?.status === 'successful' && result.order?.verified) {
        cart = [];
        saveCart();
        renderSummary();
        txUI.render(txCard, {
          stage: 'successful',
          title: 'Payment Verified & Order Confirmed',
          subtitle: 'Thank you for shopping with DVTCH. Your order has been verified and logged.',
          order: result.order
        });
      } else {
        txUI.render(txCard, {
          stage: 'failed',
          title: 'Payment Was Not Approved',
          subtitle: 'No charge was completed. You can retry safely or choose another payment method.',
          failureReason: result.order?.failureReason,
          onRetry: resetForRetry,
          onSwitchMethod: switchMethodFromError
        });
      }
    } catch (err) {
      txUI.render(txCard, {
        stage: 'failed',
        title: 'Verification Interrupted',
        subtitle: 'We could not confirm this transaction with the backend.',
        failureReason: err.message,
        onRetry: resetForRetry,
        onSwitchMethod: switchMethodFromError
      });
    } finally {
      isSubmitting = false;
      renderSummary();
    }
  }

  function resetForRetry() {
    idempotencyKey = window.crypto?.randomUUID ? window.crypto.randomUUID() : `idem-${Date.now()}-${Math.random()}`;
    isSubmitting = false;
    closeOverlay();
    renderSummary();
    form.requestSubmit();
  }

  function switchMethodFromError() {
    idempotencyKey = window.crypto?.randomUUID ? window.crypto.randomUUID() : `idem-${Date.now()}-${Math.random()}`;
    isSubmitting = false;
    closeOverlay();
    renderSummary();
    methodsMount.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  async function handleCheckoutSubmit(event) {
    event.preventDefault();
    if (isSubmitting || !cart.length) return;

    const { valid, data } = validateForm();
    if (!valid) return;

    isSubmitting = true;
    renderSummary();
    openOverlay();

    txUI.render(txCard, {
      stage: 'initiated',
      title: 'Initiating Paymob Checkout',
      subtitle: 'Securing your order details and calculating verified EGP totals.'
    });

    try {
      await new Promise(r => window.setTimeout(r, 420));
      const response = await fetch('/api/payments/intention', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cart,
          customer: data,
          paymentMethod: data.paymentMethod,
          idempotencyKey
        })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Unable to start Paymob session.');

      if (result.order?.status === 'successful' && result.order?.verified) {
        cart = [];
        saveCart();
        renderSummary();
        txUI.render(txCard, {
          stage: 'successful',
          title: 'Order Already Confirmed',
          subtitle: 'Duplicate submission prevented — displaying your verified order confirmation.',
          order: result.order
        });
        isSubmitting = false;
        return;
      }

      if (result.mode === 'sandbox') {
        txUI.render(txCard, {
          stage: 'processing',
          title: 'Paymob Sandbox Session Ready',
          subtitle: `Order ${result.reference} is pending verification for ${formatEGP(result.order?.pricing?.total)}.`,
          onSandboxAction: outcome => completeSandboxPayment(result.reference, result.sandboxToken, outcome)
        });
        return;
      }

      if (!result.checkoutUrl) throw new Error('Paymob checkout URL was not returned.');
      txUI.render(txCard, {
        stage: 'processing',
        title: 'Redirecting to Paymob Unified Checkout',
        subtitle: 'Complete your Bank Card or Mobile Wallet authorization on Paymob. Your order stays pending until verified.'
      });
      window.setTimeout(() => window.location.assign(result.checkoutUrl), 800);
    } catch (err) {
      isSubmitting = false;
      renderSummary();
      txUI.render(txCard, {
        stage: 'failed',
        title: 'Could Not Start Payment',
        subtitle: 'Please review your details and try again.',
        failureReason: err.message,
        onRetry: () => {
          closeOverlay();
          idempotencyKey = window.crypto?.randomUUID ? window.crypto.randomUUID() : `idem-${Date.now()}-${Math.random()}`;
        },
        onSwitchMethod: switchMethodFromError
      });
    }
  }

  // Event bindings
  methodsMount.addEventListener('change', e => {
    const radio = e.target.closest('input[name="paymentMethod"]');
    if (!radio) return;
    methodsMount.querySelectorAll('[data-method-card]').forEach(card => {
      card.classList.toggle('is-selected', card.dataset.methodCard === radio.value);
    });
    const showWallet = radio.value === 'wallet';
    walletPanel.hidden = !showWallet;
    if (showWallet && !form.elements.walletPhone.value && form.elements.phone.value) {
      form.elements.walletPhone.value = form.elements.phone.value;
    }
  });

  summaryItemsEl.addEventListener('click', e => {
    const quick = e.target.closest('[data-quick-add]');
    if (quick) {
      const c = getColor(quick.dataset.quickAdd);
      cart.push({
        id: product.id,
        name: product.name,
        colorId: c.id,
        color: c.name,
        displayName: c.displayName,
        swatch: c.swatch,
        swatchBorder: c.swatchBorder,
        size: 'M',
        quantity: 1,
        originalPrice: pricing.originalPrice,
        price: pricing.finalPrice,
        image: c.images[0].src
      });
      renderSummary();
      return;
    }
    const qty = e.target.closest('[data-qty]');
    if (qty) {
      const idx = Number(qty.dataset.qty);
      const delta = Number(qty.dataset.delta);
      if (cart[idx]) {
        cart[idx].quantity += delta;
        if (cart[idx].quantity < 1) cart.splice(idx, 1);
        renderSummary();
      }
      return;
    }
    const rem = e.target.closest('[data-remove]');
    if (rem) {
      cart.splice(Number(rem.dataset.remove), 1);
      renderSummary();
    }
  });

  form.addEventListener('input', e => {
    if (e.target?.name) setFieldError(e.target.name, '');
    formAlert.hidden = true;
  });

  form.addEventListener('submit', handleCheckoutSubmit);

  populateStaticControls();
  renderSummary();
})();
