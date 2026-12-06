(() => {
  const esc = v =>
    String(v ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

  const formatEGP = v => `${Number(v || 0).toLocaleString('en-US')} EGP`;

  function launchConfetti() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const existing = document.querySelector('.tx-confetti-canvas');
    if (existing) existing.remove();

    const canvas = document.createElement('canvas');
    canvas.className = 'tx-confetti-canvas';
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    document.body.append(canvas);

    const ctx = canvas.getContext('2d');
    const colors = ['#16794c', '#e65129', '#d4af37', '#17201d', '#f3efe6'];
    const particles = Array.from({ length: 68 }, () => ({
      x: canvas.width * (0.25 + Math.random() * 0.5),
      y: canvas.height * 0.32,
      vx: (Math.random() - 0.5) * 10,
      vy: -(Math.random() * 8 + 3),
      size: Math.random() * 6 + 4,
      rotation: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.22,
      color: colors[Math.floor(Math.random() * colors.length)],
      alpha: 1
    }));

    let frame = 0;
    function tick() {
      frame += 1;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let alive = false;
      for (const p of particles) {
        p.vy += 0.24;
        p.x += p.vx;
        p.y += p.vy;
        p.rotation += p.vr;
        p.alpha = Math.max(0, p.alpha - 0.011);
        if (p.alpha > 0 && p.y < canvas.height + 24) {
          alive = true;
          ctx.save();
          ctx.globalAlpha = p.alpha;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
          ctx.restore();
        }
      }
      if (alive && frame < 140) {
        window.requestAnimationFrame(tick);
      } else {
        canvas.remove();
      }
    }
    window.requestAnimationFrame(tick);
  }

  function stepMarkup(activeStage) {
    const s1 = activeStage === 'initiated' ? 'is-active' : 'is-done';
    const s2 =
      activeStage === 'initiated'
        ? ''
        : activeStage === 'processing'
        ? 'is-active'
        : activeStage === 'failed'
        ? 'is-failed'
        : 'is-done';
    const s3 = activeStage === 'successful' ? 'is-done' : activeStage === 'failed' ? 'is-failed' : '';

    return `
      <div class="tx-steps" aria-label="Payment progress">
        <div class="tx-step ${s1}"><span>1. Initiated</span><div class="tx-step-bar"></div></div>
        <div class="tx-step ${s2}"><span>2. Processing</span><div class="tx-step-bar"></div></div>
        <div class="tx-step ${s3}"><span>3. ${activeStage === 'failed' ? 'Failed' : 'Verified'}</span><div class="tx-step-bar"></div></div>
      </div>
    `;
  }

  function receiptMarkup(order) {
    if (!order) return '';
    const methodLabel = order.paymentMethod === 'wallet' ? 'Paymob Mobile Wallet' : 'Paymob Bank Card';
    return `
      <div class="tx-receipt">
        <div class="tx-receipt-head">
          <div>
            <strong>Order #${esc(order.reference)}</strong>
            ${order.transactionId ? `<div style="color:#656c67">Transaction: ${esc(order.transactionId)}</div>` : ''}
          </div>
          <span class="tx-verified-chip">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M5 13l4 4L19 7"/></svg>
            Backend Verified
          </span>
        </div>
        <div class="tx-receipt-items">
          ${(order.items || [])
            .map(
              item => `
            <div class="tx-receipt-item">
              <img src="${esc(item.image)}" alt="${esc(item.name)}" />
              <div>
                <strong>${esc(item.name)}</strong>
                <span>${esc(item.displayName || item.color)} · Size ${esc(item.size)} · Qty ${item.quantity}</span>
              </div>
              <strong style="font-family:'DM Mono',monospace;font-size:12.5px">${formatEGP(item.lineTotal)}</strong>
            </div>`
            )
            .join('')}
        </div>
        <div class="tx-receipt-grid">
          <div>
            <small>Deliver To</small>
            <strong>${esc(order.customer?.firstName)} ${esc(order.customer?.lastName)}</strong><br/>
            <span>${esc(order.customer?.address)}, ${esc(order.customer?.city)}, ${esc(order.customer?.governorate)}</span><br/>
            <span>${esc(order.customer?.phone)}</span>
          </div>
          <div>
            <small>Payment &amp; Fulfillment</small>
            <strong>${esc(methodLabel)}</strong><br/>
            <span>${order.mode === 'sandbox' ? 'Paymob Sandbox Verified' : 'Paymob Live Verified'}</span>
          </div>
        </div>
        <div class="tx-receipt-totals">
          <div><span>Original Price</span><span>${formatEGP(order.pricing?.originalSubtotal)}</span></div>
          <div><span>Discount (-${order.pricing?.discountPercent || 25}%)</span><span style="color:#16794c">-${formatEGP(order.pricing?.discountAmount)}</span></div>
          <div><span>Subtotal</span><span>${formatEGP(order.pricing?.subtotal)}</span></div>
          <div><span>Nationwide Egypt Delivery</span><span>${formatEGP(order.pricing?.deliveryFee)}</span></div>
          <div class="grand"><span>Total Paid</span><span>${formatEGP(order.pricing?.total)}</span></div>
        </div>
      </div>
    `;
  }

  window.DVTCHTransactionUI = {
    render(container, state) {
      if (!container) return;
      const { stage, title, subtitle, order, failureReason, onSandboxAction, onRetry, onSwitchMethod } = state;

      let orb = '';
      let eyebrowClass = '';
      let eyebrowText = 'Paymob Secure Transaction';
      let bodyExtra = '';

      const txIcons = {
        lock: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
        shield: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>',
        check: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M5 13l4 4L19 7"/></svg>',
        close: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'
      };

      if (stage === 'initiated') {
        eyebrowText = 'Step 1 · Payment Initiated';
        orb = `<div class="tx-orb tx-orb-initiated"><div class="tx-orb-ring"></div><div class="tx-orb-core"></div></div>`;
        bodyExtra = `<div class="tx-lock-pill">${txIcons.lock} Creating encrypted Paymob session…</div>`;
      } else if (stage === 'processing') {
        eyebrowText = 'Step 2 · Processing & Verifying';
        orb = `
          <div class="tx-orb tx-orb-processing">
            <div class="tx-orb-ring"></div>
            <div class="tx-orb-ring-inner"></div>
            <svg class="tx-orb-shield" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
              <path d="m9 12 2 2 4-4"/>
            </svg>
          </div>`;
        bodyExtra = `<div class="tx-lock-pill">${txIcons.shield} Duplicate submissions locked · Awaiting backend verification</div>`;
        if (typeof onSandboxAction === 'function') {
          bodyExtra += `
            <div class="tx-sandbox-box">
              <h3>Paymob Sandbox Test Gateway</h3>
              <p>Development test mode is active. Choose a Paymob test response so the backend verifies and signs the transaction before confirming your order:</p>
              <div class="tx-sandbox-actions">
                <button type="button" class="tx-btn tx-btn-success" data-tx-sandbox="success">${txIcons.check} Approve Test Payment</button>
                <button type="button" class="tx-btn tx-btn-danger" data-tx-sandbox="failed">${txIcons.close} Simulate Payment Failure</button>
              </div>
            </div>`;
        }
      } else if (stage === 'successful') {
        eyebrowText = 'Step 3 · Order Confirmed';
        eyebrowClass = 'is-success';
        orb = `
          <div class="tx-orb tx-orb-success">
            <svg class="tx-check-svg" viewBox="0 0 48 48" fill="none">
              <path class="tx-check-path" d="M12 25L20 33L36 16" stroke="currentColor" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </div>`;
        bodyExtra = `
          ${receiptMarkup(order)}
          <div class="tx-actions">
            <a class="tx-btn tx-btn-dark" href="/creative/">Continue Shopping</a>
            <button type="button" class="tx-btn tx-btn-outline" data-tx-print>Print Receipt</button>
          </div>`;
        launchConfetti();
      } else if (stage === 'failed') {
        eyebrowText = 'Payment Not Completed';
        eyebrowClass = 'is-failed';
        orb = `
          <div class="tx-orb tx-orb-failed">
            <svg class="tx-fail-svg" viewBox="0 0 48 48" fill="none">
              <path class="tx-fail-path" d="M15 15L33 33" stroke="currentColor" stroke-width="4.2" stroke-linecap="round"/>
              <path class="tx-fail-path" d="M33 15L15 33" stroke="currentColor" stroke-width="4.2" stroke-linecap="round"/>
            </svg>
          </div>`;
        bodyExtra = `
          <div class="tx-lock-pill" style="background:rgba(192,57,43,.09);color:#c0392b">${esc(failureReason || 'The payment gateway did not approve this transaction.')}</div>
          <div class="tx-actions">
            ${typeof onRetry === 'function' ? '<button type="button" class="tx-btn tx-btn-accent" data-tx-retry>Try Payment Again →</button>' : '<a class="tx-btn tx-btn-accent" href="/checkout/">Return to Checkout →</a>'}
            ${typeof onSwitchMethod === 'function' ? '<button type="button" class="tx-btn tx-btn-outline" data-tx-switch>Change Method</button>' : ''}
          </div>`;
      }

      container.innerHTML = `
        ${stepMarkup(stage)}
        <div class="tx-hero">
          ${orb}
          <p class="tx-eyebrow ${eyebrowClass}">${esc(eyebrowText)}</p>
          <h2 class="tx-title">${esc(title)}</h2>
          <p class="tx-subtitle">${esc(subtitle)}</p>
          ${bodyExtra}
        </div>
      `;

      container.querySelectorAll('[data-tx-sandbox]').forEach(btn => {
        btn.addEventListener('click', () => {
          btn.disabled = true;
          onSandboxAction(btn.dataset.txSandbox);
        });
      });
      container.querySelector('[data-tx-retry]')?.addEventListener('click', () => onRetry?.());
      container.querySelector('[data-tx-switch]')?.addEventListener('click', () => onSwitchMethod?.());
      container.querySelector('[data-tx-print]')?.addEventListener('click', () => window.print());
    }
  };
})();
