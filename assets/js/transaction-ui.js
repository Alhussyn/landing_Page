(() => {
  const esc = v =>
    String(v ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

  const formatEGP = v => `${Number(v || 0).toLocaleString('en-US')} EGP`;

  const METHOD_LABELS = {
    COD: 'Cash on Delivery',
    INSTAPAY: 'InstaPay Transfer',
    MOBILE_WALLET: 'Mobile Wallet Transfer'
  };

  function formatMethodLabel(method) {
    const key = String(method || '').toUpperCase();
    return METHOD_LABELS[key] || method || 'Cash on Delivery';
  }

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
    const colors = ['#16794C', '#EF4F2B', '#D4AF37', '#17201D', '#E8E2D6'];
    const particles = Array.from({ length: 64 }, () => ({
      x: canvas.width * (0.25 + Math.random() * 0.5),
      y: canvas.height * 0.32,
      vx: (Math.random() - 0.5) * 9,
      vy: -(Math.random() * 7 + 3),
      size: Math.random() * 6 + 4,
      rotation: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.2,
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
      if (alive && frame < 130) {
        window.requestAnimationFrame(tick);
      } else {
        canvas.remove();
      }
    }
    window.requestAnimationFrame(tick);
  }

  function stepMarkup(activeStage) {
    const isCodOrConfirmed = activeStage === 'successful' || activeStage === 'cod_confirmed';
    const isPending = activeStage === 'pending' || activeStage === 'transfer_submitted';
    const s1 = activeStage === 'initiated' ? 'is-active' : 'is-done';
    const s2 =
      activeStage === 'initiated'
        ? ''
        : activeStage === 'processing'
        ? 'is-active'
        : isPending
        ? 'is-pending'
        : activeStage === 'failed'
        ? 'is-failed'
        : 'is-done';
    const s3 = isCodOrConfirmed
      ? 'is-done'
      : isPending
      ? 'is-pending'
      : activeStage === 'failed'
      ? 'is-failed'
      : '';

    const s3Label =
      activeStage === 'failed'
        ? 'Attention'
        : activeStage === 'transfer_submitted'
        ? 'Review Pending'
        : activeStage === 'cod_confirmed'
        ? 'Confirmed'
        : activeStage === 'pending'
        ? 'Pending'
        : 'Completed';

    return `
      <div class="tx-steps" aria-label="Order progress">
        <div class="tx-step ${s1}"><span>1. Order Saved</span><div class="tx-step-bar"></div></div>
        <div class="tx-step ${s2}"><span>2. Payment</span><div class="tx-step-bar"></div></div>
        <div class="tx-step ${s3}"><span>3. ${s3Label}</span><div class="tx-step-bar"></div></div>
      </div>
    `;
  }

  function sanitizeCustomerMessage(raw) {
    const text = String(raw || '').trim();
    if (!text || /sandbox|pmp|sbx|stack|token|hmac|undefined|null|exception/i.test(text)) {
      return 'We could not complete this step. Please review your details and try again.';
    }
    return text;
  }

  function whatsappActionMarkup(whatsappFollowup, whatsappIcon) {
    if (!whatsappFollowup || !whatsappFollowup.redirectUrl) return '';
    if (!whatsappFollowup.configured) {
      return `<div class="tx-status-note">Need shipping updates? Contact Customer Support via phone or email with your order reference while WhatsApp Business configuration is finalized.</div>`;
    }
    return `<a class="tx-btn tx-btn-whatsapp" href="${esc(whatsappFollowup.redirectUrl)}" target="_blank" rel="noopener noreferrer">${whatsappIcon} Contact Us on WhatsApp</a>`;
  }

  function receiptMarkup(order, { hiddenByDefault = false } = {}) {
    if (!order) return '';
    const methodLabel = formatMethodLabel(order.paymentMethod);
    const chipLabel =
      order.paymentStatus === 'PAID'
        ? 'Paid'
        : order.paymentStatus === 'PENDING_VERIFICATION'
        ? 'Pending Review'
        : order.paymentStatus === 'REJECTED'
        ? 'Rejected'
        : 'Pay on Delivery';

    return `
      <div class="tx-receipt" id="tx-order-receipt" ${hiddenByDefault ? 'hidden' : ''}>
        <div class="tx-receipt-head">
          <div>
            <strong>Order #${esc(order.reference)}</strong>
          </div>
          <span class="tx-verified-chip">${esc(chipLabel)}</span>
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
              <strong style="font-family:'DM Mono',monospace;font-size:13px">${formatEGP(item.lineTotal)}</strong>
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
            <small>Payment &amp; Delivery</small>
            <strong>${esc(methodLabel)}</strong><br/>
            <span>Payment Status: ${esc(order.paymentStatus || 'UNPAID')}</span><br/>
            <span>Estimated Delivery: 2–5 Business Days</span>
          </div>
        </div>
        <div class="tx-receipt-totals">
          <div><span>Original Price</span><span>${formatEGP(order.pricing?.originalSubtotal)}</span></div>
          <div><span>Discount (-${order.pricing?.discountPercent || 25}%)</span><span style="color:#16794C">-${formatEGP(order.pricing?.discountAmount)}</span></div>
          <div><span>Subtotal</span><span>${formatEGP(order.pricing?.subtotal)}</span></div>
          <div><span>Nationwide Egypt Delivery</span><span>${formatEGP(order.pricing?.deliveryFee)}</span></div>
          <div class="grand"><span>${order.paymentStatus === 'PAID' ? 'Total Paid' : 'Order Total'}</span><span>${formatEGP(order.pricing?.total)}</span></div>
        </div>
      </div>
    `;
  }

  window.DVTCHTransactionUI = {
    render(container, state) {
      if (!container) return;
      const {
        stage,
        title,
        subtitle,
        order,
        reference,
        amount,
        failureReason,
        whatsappFollowup,
        onCheckStatus,
        onRetry,
        onSwitchMethod
      } = state;

      let orb = '';
      let eyebrowClass = '';
      let eyebrowText = 'Order Status';
      let bodyExtra = '';

      const txIcons = {
        lock: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
        clock: '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
        whatsapp: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>'
      };

      const displayRef = order?.reference || reference || null;
      const displayAmount = order?.pricing?.total ?? amount ?? null;

      if (stage === 'initiated') {
        eyebrowText = 'Step 1 · Creating Order';
        orb = `<div class="tx-orb tx-orb-initiated"><div class="tx-orb-ring"></div><div class="tx-orb-core"></div></div>`;
        bodyExtra = `<div class="tx-status-note">${txIcons.lock} Saving your order and verifying totals…</div>`;
      } else if (stage === 'processing') {
        eyebrowText = 'Step 2 · Uploading Proof';
        eyebrowClass = 'is-pending';
        orb = `<div class="tx-orb tx-orb-processing"><div class="tx-orb-ring"></div>${txIcons.clock}</div>`;
        if (displayRef || displayAmount !== null) {
          bodyExtra += `
            <div class="tx-meta-grid">
              ${displayRef ? `<div class="tx-meta-box"><small>Order Reference</small><strong>#${esc(displayRef)}</strong></div>` : ''}
              ${displayAmount !== null ? `<div class="tx-meta-box"><small>Amount</small><strong>${formatEGP(displayAmount)}</strong></div>` : ''}
            </div>`;
        }
      } else if (stage === 'cod_confirmed') {
        eyebrowText = 'Cash on Delivery · Order Placed';
        eyebrowClass = 'is-success';
        orb = `
          <div class="tx-orb tx-orb-success">
            <svg class="tx-check-svg" viewBox="0 0 48 48" fill="none">
              <path class="tx-check-path" d="M12 25L20 33L36 16" stroke="currentColor" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </div>`;
        bodyExtra = `
          <div class="tx-meta-grid">
            ${displayRef ? `<div class="tx-meta-box"><small>Order Reference</small><strong>#${esc(displayRef)}</strong></div>` : ''}
            <div class="tx-meta-box"><small>Payment Method</small><strong>Cash on Delivery</strong></div>
            <div class="tx-meta-box"><small>Payment Status</small><strong>UNPAID (Pay on Delivery)</strong></div>
            ${displayAmount !== null ? `<div class="tx-meta-box"><small>Total Due</small><strong>${formatEGP(displayAmount)}</strong></div>` : ''}
          </div>
          ${receiptMarkup(order, { hiddenByDefault: true })}
          <div class="tx-actions">
            ${whatsappActionMarkup(whatsappFollowup, txIcons.whatsapp)}
            <button type="button" class="tx-btn tx-btn-dark" data-tx-track>Track Order</button>
            <a class="tx-btn tx-btn-outline" href="/creative/">Continue Shopping</a>
          </div>`;
        if (whatsappFollowup && !whatsappFollowup.configured) {
          bodyExtra = bodyExtra.replace('<div class="tx-actions">', `${whatsappActionMarkup(whatsappFollowup, txIcons.whatsapp)}<div class="tx-actions">`);
        }
        launchConfetti();
      } else if (stage === 'transfer_submitted' || stage === 'pending') {
        const isLookup = stage === 'pending' && !order;
        eyebrowText = isLookup ? 'Payment Pending' : 'Transfer Proof Submitted';
        eyebrowClass = 'is-pending';
        orb = `<div class="tx-orb tx-orb-pending">${txIcons.clock}</div>`;

        bodyExtra = `
          <div class="tx-meta-grid">
            ${displayRef ? `<div class="tx-meta-box"><small>Order Reference</small><strong>#${esc(displayRef)}</strong></div>` : ''}
            ${order?.paymentMethod ? `<div class="tx-meta-box"><small>Payment Method</small><strong>${esc(formatMethodLabel(order.paymentMethod))}</strong></div>` : ''}
            ${order?.paymentStatus ? `<div class="tx-meta-box"><small>Payment Status</small><strong>${esc(order.paymentStatus)}</strong></div>` : ''}
            ${order?.proofStatus ? `<div class="tx-meta-box"><small>Proof Status</small><strong>${esc(order.proofStatus)}</strong></div>` : ''}
            ${displayAmount !== null ? `<div class="tx-meta-box"><small>Amount</small><strong>${formatEGP(displayAmount)}</strong></div>` : ''}
          </div>
          ${whatsappFollowup && !whatsappFollowup.configured ? whatsappActionMarkup(whatsappFollowup, txIcons.whatsapp) : ''}
          ${receiptMarkup(order, { hiddenByDefault: true })}
          <div class="tx-actions">
            ${whatsappFollowup && whatsappFollowup.configured ? whatsappActionMarkup(whatsappFollowup, txIcons.whatsapp) : ''}
            ${order ? '<button type="button" class="tx-btn tx-btn-dark" data-tx-track>Order Details</button>' : ''}
            ${typeof onCheckStatus === 'function' ? '<button type="button" class="tx-btn tx-btn-dark" data-tx-check-status>Check Order Status</button>' : ''}
            <a class="tx-btn tx-btn-outline" href="/creative/">Continue Shopping</a>
          </div>`;
      } else if (stage === 'successful') {
        eyebrowText = 'Payment Verified';
        eyebrowClass = 'is-success';
        orb = `
          <div class="tx-orb tx-orb-success">
            <svg class="tx-check-svg" viewBox="0 0 48 48" fill="none">
              <path class="tx-check-path" d="M12 25L20 33L36 16" stroke="currentColor" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </div>`;
        bodyExtra = `
          <div class="tx-meta-grid">
            ${displayRef ? `<div class="tx-meta-box"><small>Order Number</small><strong>#${esc(displayRef)}</strong></div>` : ''}
            ${order?.paymentMethod ? `<div class="tx-meta-box"><small>Payment Method</small><strong>${esc(formatMethodLabel(order.paymentMethod))}</strong></div>` : ''}
            ${displayAmount !== null ? `<div class="tx-meta-box"><small>Amount Paid</small><strong>${formatEGP(displayAmount)}</strong></div>` : ''}
            <div class="tx-meta-box"><small>Estimated Delivery</small><strong>2–5 Business Days</strong></div>
          </div>
          ${receiptMarkup(order, { hiddenByDefault: true })}
          <div class="tx-actions">
            ${whatsappFollowup && whatsappFollowup.configured ? whatsappActionMarkup(whatsappFollowup, txIcons.whatsapp) : ''}
            <button type="button" class="tx-btn tx-btn-dark" data-tx-track>Track Order</button>
            <a class="tx-btn tx-btn-outline" href="/creative/">Continue Shopping</a>
            <button type="button" class="tx-btn tx-btn-outline" data-tx-print>Print Receipt</button>
          </div>`;
        launchConfetti();
      } else if (stage === 'failed') {
        eyebrowText = 'Action Required';
        eyebrowClass = 'is-failed';
        orb = `
          <div class="tx-orb tx-orb-failed">
            <svg class="tx-fail-svg" viewBox="0 0 48 48" fill="none">
              <path class="tx-fail-path" d="M15 15L33 33" stroke="currentColor" stroke-width="4.2" stroke-linecap="round"/>
              <path class="tx-fail-path" d="M33 15L15 33" stroke="currentColor" stroke-width="4.2" stroke-linecap="round"/>
            </svg>
          </div>`;
        bodyExtra = `
          <div class="tx-status-note is-failed">${esc(sanitizeCustomerMessage(failureReason))}</div>
          ${displayRef ? `<div class="tx-meta-grid"><div class="tx-meta-box"><small>Order Reference</small><strong>#${esc(displayRef)}</strong></div></div>` : ''}
          <div class="tx-actions">
            ${typeof onRetry === 'function' ? '<button type="button" class="tx-btn tx-btn-accent" data-tx-retry>Try Again</button>' : ''}
            <a class="tx-btn tx-btn-outline" href="/checkout/">Return to Checkout</a>
            ${typeof onSwitchMethod === 'function' ? '<button type="button" class="tx-btn tx-btn-outline" data-tx-switch>Change Method</button>' : '<a class="tx-btn tx-btn-outline" href="/creative/#trust-policies">Customer Support</a>'}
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

      container.querySelector('[data-tx-check-status]')?.addEventListener('click', btnEvent => {
        const btn = btnEvent.currentTarget;
        btn.disabled = true;
        onCheckStatus?.();
      });
      container.querySelector('[data-tx-track]')?.addEventListener('click', () => {
        const receipt = container.querySelector('#tx-order-receipt');
        if (receipt) {
          receipt.hidden = !receipt.hidden;
          if (!receipt.hidden) receipt.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      });
      container.querySelector('[data-tx-retry]')?.addEventListener('click', () => onRetry?.());
      container.querySelector('[data-tx-switch]')?.addEventListener('click', () => onSwitchMethod?.());
      container.querySelector('[data-tx-print]')?.addEventListener('click', () => window.print());
    }
  };
})();
