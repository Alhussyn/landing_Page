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
  let selectedMethod = paymentMethods[0]?.id || 'COD';
  let serverPayConfig = null;
  let stagedProofFile = null;
  let previewObjectUrl = null;
  let currentTotal = 0;
  let activeOrderRef = null;

  const form = document.getElementById('checkout-form');
  const governorateSelect = document.getElementById('governorate');
  const methodsMount = document.getElementById('payment-methods-mount');
  const codPanel = document.getElementById('cod-info-panel');
  const transferPanel = document.getElementById('transfer-proof-panel');
  const devNotice = document.getElementById('dev-payment-notice');
  const transferKicker = document.getElementById('transfer-kicker');
  const transferTitle = document.getElementById('transfer-title');
  const transferRecipient = document.getElementById('transfer-recipient');
  const transferDestLabel = document.getElementById('transfer-dest-label');
  const transferDestination = document.getElementById('transfer-destination');
  const transferOrderRef = document.getElementById('transfer-order-ref');
  const copyDestBtn = document.getElementById('copy-destination-btn');

  const dropzone = document.getElementById('proof-dropzone');
  const fileInput = document.getElementById('proof-file-input');
  const browseBtn = document.getElementById('browse-proof-btn');
  const dropzoneEmpty = document.getElementById('dropzone-empty');
  const proofPreview = document.getElementById('proof-preview');
  const proofPreviewImg = document.getElementById('proof-preview-img');
  const proofFileName = document.getElementById('proof-file-name');
  const proofFileSize = document.getElementById('proof-file-size');
  const proofProgressWrap = document.getElementById('proof-upload-progress');
  const proofProgressBar = document.getElementById('proof-upload-bar');
  const proofStatusPill = document.getElementById('proof-status-pill');
  const replaceProofBtn = document.getElementById('replace-proof-btn');
  const removeProofBtn = document.getElementById('remove-proof-btn');
  const proofErrEl = document.getElementById('proof-field-err');

  const summaryItemsEl = document.getElementById('summary-items');
  const summaryTotalsEl = document.getElementById('summary-totals');
  const submitBtn = document.getElementById('submit-payment-btn');
  const submitBtnLabel = document.getElementById('submit-btn-label');
  const submitAmountEl = document.getElementById('submit-amount');
  const formAlert = document.getElementById('form-alert');
  const trustBox = document.getElementById('checkout-trust-box');
  const mobileToggle = document.getElementById('mobile-summary-toggle');
  const summaryBody = document.getElementById('summary-panel-body');
  const mobileCountEl = document.getElementById('mobile-summary-count');
  const mobileTotalEl = document.getElementById('mobile-summary-total');
  const txOverlay = document.getElementById('tx-overlay');
  const txCard = document.getElementById('tx-card');

  function methodIcon(id) {
    if (id === 'COD') {
      return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M1 3h15v13H1z"/><path d="M16 8h4l3 3v5h-7z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>';
    }
    if (id === 'INSTAPAY') {
      return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M3 21h18"/><path d="M3 10h18"/><path d="M5 6l7-3 7 3"/><path d="M4 10v11M10 10v11M14 10v11M20 10v11"/></svg>';
    }
    return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M16 12h4"/><circle cx="16.5" cy="12" r="1"/></svg>';
  }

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

    renderPaymentMethodCards();

    const coIcons = {
      shield: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>',
      truck: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M1 3h15v13H1z"/><path d="M16 8h4l3 3v5h-7z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>',
      eye: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
      refresh: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 2v6h-6"/><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M3 22v-6h6"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/></svg>'
    };

    trustBox.innerHTML = `
      <div class="co-trust-line"><span class="co-trust-icon">${coIcons.shield}</span><div><strong>Verified Transfers:</strong> Transfer proofs are reviewed by our team before confirmation.</div></div>
      <div class="co-trust-line"><span class="co-trust-icon">${coIcons.truck}</span><div><strong>20 EGP Nationwide Delivery:</strong> ${esc(policies.deliveryPolicy.estimatedWindow)}</div></div>
      <div class="co-trust-line"><span class="co-trust-icon">${coIcons.eye}</span><div><strong>Inspection Policy:</strong> ${esc(policies.deliveryPolicy.inspectionClause)}</div></div>
      <div class="co-trust-line"><span class="co-trust-icon">${coIcons.refresh}</span><div><strong>Return &amp; Exchange:</strong> ${esc(policies.returnExchangePolicy.points[0])}</div></div>
    `;
  }

  function getAvailablePaymentMethods() {
    if (!serverPayConfig) return paymentMethods;
    return paymentMethods.filter(m => {
      if (m.id === 'INSTAPAY') return serverPayConfig.instapay?.available !== false;
      if (m.id === 'MOBILE_WALLET') return serverPayConfig.mobileWallet?.available !== false;
      return true;
    });
  }

  function renderPaymentMethodCards() {
    const methods = getAvailablePaymentMethods();
    if (!methods.some(m => m.id === selectedMethod)) {
      selectedMethod = methods[0]?.id || 'COD';
    }

    methodsMount.innerHTML = methods
      .map(
        m => `
      <label class="co-method-card ${m.id === selectedMethod ? 'is-selected' : ''}" data-method-card="${esc(m.id)}">
        <input type="radio" name="paymentMethod" value="${esc(m.id)}" ${m.id === selectedMethod ? 'checked' : ''} />
        <span class="co-method-icon">${methodIcon(m.id)}</span>
        <div class="co-method-meta">
          <strong>${esc(m.label)}</strong>
          <span>${esc(m.sublabel)}</span>
        </div>
        <span class="co-method-badge">${esc(m.badge)}</span>
      </label>`
      )
      .join('');

    syncPaymentPanels();
  }

  function syncPaymentPanels() {
    const isCod = selectedMethod === 'COD';
    codPanel.hidden = !isCod;
    transferPanel.hidden = isCod;

    if (submitBtnLabel) {
      submitBtnLabel.textContent = isCod ? 'Confirm COD Order' : 'Submit Order & Proof';
    }

    if (!isCod) {
      const isInsta = selectedMethod === 'INSTAPAY';
      const info = isInsta ? serverPayConfig?.instapay : serverPayConfig?.mobileWallet;

      transferKicker.textContent = isInsta ? 'InstaPay Bank Transfer' : 'Mobile Wallet Transfer';
      transferTitle.textContent = isInsta
        ? 'Transfer via InstaPay & Upload Screenshot'
        : 'Transfer via Mobile Wallet & Upload Screenshot';
      transferDestLabel.textContent = isInsta ? 'InstaPay Account / Number' : 'Wallet Phone Number';

      transferRecipient.textContent = info?.recipientName || 'Loading…';
      transferDestination.textContent = (isInsta ? info?.destination : info?.number) || 'Loading…';
      transferOrderRef.textContent = activeOrderRef ? `#${activeOrderRef}` : 'Assigned upon submission';

      const showDevWarning = info ? !info.configured : false;
      devNotice.hidden = !showDevWarning;
    }
  }

  function formatFileSize(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function setProofError(msg) {
    dropzone?.classList.toggle('has-error', Boolean(msg));
    if (proofErrEl) proofErrEl.textContent = msg || '';
  }

  function clearStagedProof() {
    stagedProofFile = null;
    if (previewObjectUrl) {
      URL.revokeObjectURL(previewObjectUrl);
      previewObjectUrl = null;
    }
    if (fileInput) fileInput.value = '';
    dropzoneEmpty.hidden = false;
    proofPreview.hidden = true;
    proofProgressWrap.hidden = true;
    proofProgressBar.style.width = '0%';
    proofStatusPill.textContent = 'Ready to Upload';
    proofStatusPill.className = 'co-proof-pill';
    setProofError('');
  }

  function handleSelectedFile(file) {
    setProofError('');
    formAlert.hidden = true;
    if (!file) return;

    const maxBytes = serverPayConfig?.maxProofBytes || 5 * 1024 * 1024;
    const extMatch = /\.(png|jpe?g|webp)$/i.test(file.name || '');
    const mimeOk = ['image/png', 'image/jpeg', 'image/webp'].includes(file.type);

    if (!extMatch && !mimeOk) {
      clearStagedProof();
      setProofError('Unsupported file format. Please select a PNG, JPG, JPEG, or WebP screenshot.');
      return;
    }
    if (file.size <= 0) {
      clearStagedProof();
      setProofError('Selected file is empty. Please choose a valid payment screenshot.');
      return;
    }
    if (file.size > maxBytes) {
      clearStagedProof();
      const maxMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
      setProofError(`File is too large (${formatFileSize(file.size)}). Maximum allowed size is ${maxMb} MB.`);
      return;
    }

    if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
    stagedProofFile = file;
    previewObjectUrl = URL.createObjectURL(file);

    proofPreviewImg.src = previewObjectUrl;
    proofFileName.textContent = file.name || 'payment-screenshot';
    proofFileSize.textContent = formatFileSize(file.size);
    proofProgressWrap.hidden = true;
    proofProgressBar.style.width = '0%';
    proofStatusPill.textContent = 'Ready to Upload';
    proofStatusPill.className = 'co-proof-pill';
    dropzoneEmpty.hidden = true;
    proofPreview.hidden = false;
  }

  function renderSummary() {
    const units = cart.reduce((sum, l) => sum + l.quantity, 0);
    const origSub = pricing.originalPrice * units;
    const subtotal = pricing.finalPrice * units;
    const discount = origSub - subtotal;
    const delivery = units > 0 ? pricing.deliveryFee : 0;
    const total = subtotal + delivery;
    currentTotal = total;

    document.querySelectorAll('[data-live-total]').forEach(el => {
      el.textContent = formatEGP(total);
    });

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
    if (mobileCountEl) mobileCountEl.textContent = String(units);
    if (mobileTotalEl) {
      const collapsed = summaryBody?.classList.contains('is-collapsed');
      mobileTotalEl.textContent = `${formatEGP(total)} ${collapsed ? '▸' : '▾'}`;
    }
    submitBtn.disabled = units === 0 || isSubmitting;
    submitBtn.classList.toggle('is-loading', isSubmitting);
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

    if (selectedMethod === 'INSTAPAY' || selectedMethod === 'MOBILE_WALLET') {
      if (!stagedProofFile) {
        setProofError('Please upload a clear transfer screenshot showing the amount and reference number.');
        valid = false;
      }
    } else {
      setProofError('');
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

  function uploadProofWithProgress(reference, uploadToken, file) {
    return new Promise((resolve, reject) => {
      const formData = new FormData();
      formData.append('proof', file);

      const xhr = new XMLHttpRequest();
      xhr.open('POST', `/api/orders/${encodeURIComponent(reference)}/proof`, true);
      xhr.withCredentials = true;
      xhr.setRequestHeader('X-Requested-With', 'DVTCH-Web');
      if (uploadToken) {
        xhr.setRequestHeader('x-upload-token', uploadToken);
      }
      const token = window.DVTCHAuth?.getAccessToken?.();
      if (token) {
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      }

      proofProgressWrap.hidden = false;
      proofProgressBar.style.width = '10%';
      proofStatusPill.textContent = 'Uploading…';
      proofStatusPill.className = 'co-proof-pill';

      xhr.upload.onprogress = evt => {
        if (evt.lengthComputable && evt.total > 0) {
          const pct = Math.min(96, Math.round((evt.loaded / evt.total) * 100));
          proofProgressBar.style.width = `${pct}%`;
        }
      };

      xhr.onload = () => {
        let payload = {};
        try {
          payload = JSON.parse(xhr.responseText || '{}');
        } catch {
          payload = {};
        }
        if (xhr.status >= 200 && xhr.status < 300) {
          proofProgressBar.style.width = '100%';
          proofStatusPill.textContent = 'Proof Submitted';
          proofStatusPill.className = 'co-proof-pill is-success';
          resolve(payload);
        } else {
          proofStatusPill.textContent = 'Upload Failed';
          proofStatusPill.className = 'co-proof-pill is-error';
          reject(new Error(payload.message || 'Unable to upload payment screenshot.'));
        }
      };

      xhr.onerror = () => {
        proofStatusPill.textContent = 'Upload Failed';
        proofStatusPill.className = 'co-proof-pill is-error';
        reject(new Error('Network error while uploading payment proof. Please retry.'));
      };

      xhr.send(formData);
    });
  }

  function resetForRetry() {
    isSubmitting = false;
    closeOverlay();
    renderSummary();
  }

  function switchMethodFromError() {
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
      title: 'Saving Your Order',
      subtitle: 'Preparing your order details and verifying totals.'
    });

    try {
      const reqOptions = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cart,
          customer: data,
          paymentMethod: selectedMethod,
          idempotencyKey
        })
      };

      const orderRes = window.DVTCHAuth
        ? await window.DVTCHAuth.authFetch('/api/orders', reqOptions)
        : await fetch('/api/orders', reqOptions);
      const orderPayload = await orderRes.json().catch(() => ({}));
      if (!orderRes.ok) {
        throw new Error(orderPayload.message || 'Unable to place your order.');
      }

      activeOrderRef = orderPayload.reference || orderPayload.order?.reference;
      if (transferOrderRef && activeOrderRef) {
        transferOrderRef.textContent = `#${activeOrderRef}`;
      }

      if (selectedMethod === 'COD') {
        cart = [];
        saveCart();
        renderSummary();
        txUI.render(txCard, {
          stage: 'cod_confirmed',
          title: 'Order Placed — Cash on Delivery',
          subtitle: 'Thank you! Your order has been saved with Cash on Delivery and is awaiting confirmation.',
          order: orderPayload.order,
          whatsappFollowup: orderPayload.whatsappFollowup
        });
        isSubmitting = false;
        renderSummary();
        return;
      }

      let finalOrder = orderPayload.order;
      let whatsappFollowup = orderPayload.whatsappFollowup;

      if (orderPayload.proofUploadRequired) {
        txUI.render(txCard, {
          stage: 'processing',
          title: 'Uploading Payment Proof',
          subtitle: 'Securely attaching your transfer screenshot to your order…',
          order: orderPayload.order,
          reference: activeOrderRef
        });

        const proofResult = await uploadProofWithProgress(
          activeOrderRef,
          orderPayload.uploadToken,
          stagedProofFile
        );
        finalOrder = proofResult.order;
        whatsappFollowup = proofResult.whatsappFollowup;
      }

      cart = [];
      saveCart();
      renderSummary();

      txUI.render(txCard, {
        stage: 'transfer_submitted',
        title: 'Order & Payment Proof Submitted',
        subtitle: 'Your transfer screenshot is awaiting verification by our team. You can follow up on WhatsApp below.',
        order: finalOrder,
        whatsappFollowup
      });
    } catch (err) {
      setProofError(err.message);
      txUI.render(txCard, {
        stage: 'failed',
        title: 'Could Not Complete Submission',
        subtitle: 'Your order details were preserved so you can retry without creating a duplicate order.',
        reference: activeOrderRef,
        failureReason: err.message,
        onRetry: resetForRetry,
        onSwitchMethod: switchMethodFromError
      });
    } finally {
      isSubmitting = false;
      renderSummary();
    }
  }

  // Payment method selection
  methodsMount.addEventListener('change', e => {
    const radio = e.target.closest('input[name="paymentMethod"]');
    if (!radio) return;
    selectedMethod = radio.value;
    methodsMount.querySelectorAll('[data-method-card]').forEach(card => {
      card.classList.toggle('is-selected', card.dataset.methodCard === selectedMethod);
    });
    setProofError('');
    formAlert.hidden = true;
    syncPaymentPanels();
  });

  // Drag & drop + file browse events
  browseBtn?.addEventListener('click', e => {
    e.stopPropagation();
    fileInput?.click();
  });

  replaceProofBtn?.addEventListener('click', e => {
    e.stopPropagation();
    fileInput?.click();
  });

  removeProofBtn?.addEventListener('click', e => {
    e.stopPropagation();
    clearStagedProof();
  });

  dropzone?.addEventListener('click', e => {
    if (e.target.closest('button')) return;
    fileInput?.click();
  });

  dropzone?.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInput?.click();
    }
  });

  fileInput?.addEventListener('change', () => {
    if (fileInput.files && fileInput.files[0]) {
      handleSelectedFile(fileInput.files[0]);
    }
  });

  ['dragenter', 'dragover'].forEach(evtName => {
    dropzone?.addEventListener(evtName, e => {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.add('is-dragover');
    });
  });

  ['dragleave', 'drop'].forEach(evtName => {
    dropzone?.addEventListener(evtName, e => {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.remove('is-dragover');
    });
  });

  dropzone?.addEventListener('drop', e => {
    const droppedFile = e.dataTransfer?.files?.[0];
    if (droppedFile) {
      handleSelectedFile(droppedFile);
    }
  });

  copyDestBtn?.addEventListener('click', async () => {
    const value = transferDestination?.textContent?.trim();
    if (!value || value === '—') return;
    try {
      await navigator.clipboard.writeText(value);
      copyDestBtn.textContent = 'Copied';
      window.setTimeout(() => {
        copyDestBtn.textContent = 'Copy';
      }, 1600);
    } catch {
      copyDestBtn.textContent = 'Copy';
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

  mobileToggle?.addEventListener('click', () => {
    const collapsed = summaryBody.classList.toggle('is-collapsed');
    mobileToggle.setAttribute('aria-expanded', String(!collapsed));
    const totalText = mobileTotalEl?.textContent?.replace(/[▾▸]/g, '').trim() || '0 EGP';
    if (mobileTotalEl) mobileTotalEl.textContent = `${totalText} ${collapsed ? '▸' : '▾'}`;
  });

  populateStaticControls();
  renderSummary();

  fetch('/api/payments/config')
    .then(r => (r.ok ? r.json() : null))
    .then(data => {
      if (!data) return;
      serverPayConfig = data;
      renderPaymentMethodCards();
    })
    .catch(() => {
      // Keep default options when offline.
    });

  if (window.DVTCHAuth) {
    window.DVTCHAuth.ensureSession().then(user => {
      if (!user) return;
      const fillIfEmpty = (name, val) => {
        const el = form.elements[name];
        if (el && !String(el.value || '').trim() && val) el.value = val;
      };
      fillIfEmpty('firstName', user.firstName);
      fillIfEmpty('lastName', user.lastName);
      fillIfEmpty('email', user.email);
      fillIfEmpty('phone', user.phone);
    });
  }
})();
