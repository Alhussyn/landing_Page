(() => {
  const shop = document.body.dataset.shop || (document.body.classList.contains('theme-modern') ? 'modern' : 'creative');
  const catalog = {
    modern: [
      { id: 'voltage-blazer', name: 'Voltage Blazer', price: 2190, colors: ['Electric blue', 'Void black'], sizes: ['S', 'M', 'L'], image: 'sources/Gemini_Generated_Image_xkcgd1xkcgd1xkcg (1).jpeg' },
      { id: 'signal-top', name: 'Signal Top', price: 790, colors: ['Hyper pink', 'Cloud'], sizes: ['XS', 'S', 'M', 'L'], image: 'sources/Gemini_Generated_Image_nyertonyertonyer.jpeg' },
      { id: 'orbit-pant', name: 'Orbit Pant', price: 1290, colors: ['Void black', 'Graphite'], sizes: ['S', 'M', 'L', 'XL'], image: 'sources/Gemini_Generated_Image_p0gvpap0gvpap0gv.jpeg' }
    ],
    creative: [
      { id: 'fold-4', name: 'Fold No. 4', price: 450, colors: ['Ink', 'Chalk'], sizes: ['S', 'M', 'L'], image: 'sources/Gemini_Generated_Image_lxbuqnlxbuqnlxbu (1).jpeg', colorImages: { Ink: 'sources/Gemini_Generated_Image_lxbuqnlxbuqnlxbu (1).jpeg', Chalk: 'sources/Gemini_Generated_Image_r1b2f5r1b2f5r1b2 (1).jpeg' } },
      { id: 'loop-2', name: 'Loop No. 2', price: 480, colors: ['Chalk', 'Ink'], sizes: ['S', 'M', 'L'], image: 'sources/Gemini_Generated_Image_r1b2f5r1b2f5r1b2 (1).jpeg', colorImages: { Chalk: 'sources/Gemini_Generated_Image_r1b2f5r1b2f5r1b2 (1).jpeg', Ink: 'sources/Gemini_Generated_Image_lxbuqnlxbuqnlxbu (1).jpeg' } },
      { id: 'signal-7', name: 'Signal No. 7', price: 425, colors: ['Ink', 'Chalk'], sizes: ['XS', 'S', 'M', 'L', 'XL'], image: 'sources/layer-z1-professional-e-commerce-t-shirt-photography-act.png', colorImages: { Ink: 'sources/layer-z1-professional-e-commerce-t-shirt-photography-act.png', Chalk: 'sources/Gemini_Generated_Image_r1b2f5r1b2f5r1b2 (1).jpeg' } }
    ]
  };
  const products = catalog[shop] || [];
  const money = value => new Intl.NumberFormat('en-EG', { style: 'currency', currency: 'EGP', maximumFractionDigits: 0 }).format(value);
  let cart = JSON.parse(localStorage.getItem(`${shop}-cart`) || '[]');
  // Keep a returning Creative shopper's saved bag aligned with the current prices and colour photos.
  if (shop === 'creative') {
    cart = cart.map(line => {
      const product = products.find(item => item.id === line.id);
      if (!product) return line;
      const color = product.colors.includes(line.color) ? line.color : product.colors[0];
      return { ...line, price: product.price, color, image: product.colorImages?.[color] || product.image };
    });
  }
  let active = null;
  const save = () => localStorage.setItem(`${shop}-cart`, JSON.stringify(cart));
  const esc = value => String(value).replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char]));

  document.querySelectorAll('.product-card').forEach((card, index) => {
    const product = products[index]; if (!product) return;
    card.dataset.product = product.id;
    card.querySelector('h3').insertAdjacentHTML('afterend', `<strong class="price">${money(product.price)}</strong>`);
    card.querySelector('button').setAttribute('aria-label', `View ${product.name}`);
  });
  const shell = document.createElement('div');
  shell.innerHTML = `
    <div class="commerce-layer" aria-live="polite"></div>
    <aside class="cart-drawer" aria-label="Shopping bag" aria-hidden="true">
      <div class="drawer-head"><div><p class="eyebrow">Your selection</p><h2>Bag <span class="cart-count">0</span></h2></div><button class="icon-button close-cart" aria-label="Close bag">×</button></div>
      <div class="cart-items"></div>
      <div class="cart-empty"><p>Your bag is waiting for something good.</p><button class="text-button close-cart">Keep browsing</button></div>
      <div class="cart-total"><div><span>Subtotal</span><strong class="subtotal">EGP 0</strong></div><small>Taxes and delivery are calculated at checkout.</small><button class="checkout-button">Secure checkout <b>→</b></button></div>
    </aside>
    <section class="product-modal" role="dialog" aria-modal="true" aria-label="Product details" aria-hidden="true"><div class="product-dialog"></div></section>
    <section class="checkout-modal" role="dialog" aria-modal="true" aria-label="Secure checkout" aria-hidden="true"><div class="checkout-dialog"></div></section>`;
  document.body.append(shell);
  const layer = document.querySelector('.commerce-layer'), drawer = document.querySelector('.cart-drawer'), productModal = document.querySelector('.product-modal'), checkoutModal = document.querySelector('.checkout-modal');
  const lock = value => document.body.classList.toggle('commerce-open', value);
  const closeAll = () => { drawer.classList.remove('is-open'); productModal.classList.remove('is-open'); checkoutModal.classList.remove('is-open'); layer.classList.remove('is-active'); lock(false); };
  const show = target => { closeAll(); target.classList.add('is-open'); layer.classList.add('is-active'); lock(true); };

  function renderCart() {
    const count = cart.reduce((sum, line) => sum + line.quantity, 0);
    const total = cart.reduce((sum, line) => sum + line.price * line.quantity, 0);
    document.querySelectorAll('.cart-count, .bag span').forEach(el => el.textContent = count);
    document.querySelector('.subtotal').textContent = money(total);
    document.querySelector('.cart-items').innerHTML = cart.map((line, index) => `<article class="cart-line"><img src="${line.image}" alt=""/><div><h3>${esc(line.name)}</h3><p>${esc(line.color)} / ${esc(line.size)}</p><strong>${money(line.price)}</strong><div class="quantity"><button data-qty="${index}" data-change="-1" aria-label="Decrease quantity">−</button><span>${line.quantity}</span><button data-qty="${index}" data-change="1" aria-label="Increase quantity">+</button></div></div><button class="remove" data-remove="${index}" aria-label="Remove ${esc(line.name)}">×</button></article>`).join('');
    document.querySelector('.cart-empty').hidden = cart.length > 0;
    document.querySelector('.cart-total').hidden = cart.length === 0;
    save();
  }
  function openProduct(product) {
    active = product;
    const initialColor = product.colors[0];
    const initialImage = product.colorImages?.[initialColor] || product.image;
    document.querySelector('.product-dialog').innerHTML = `<button class="icon-button close-product" aria-label="Close">×</button><div class="product-image"><img src="${initialImage}" alt="${esc(product.name)} in ${esc(initialColor)}"/></div><div class="product-info"><p class="eyebrow">Limited / locally delivered</p><h2>${esc(product.name)}</h2><p class="product-price">${money(product.price)}</p><p class="product-copy">A considered piece designed to move easily through the everyday.</p><fieldset><legend>Color <span class="selected-color">${esc(initialColor)}</span></legend><div class="options colors">${product.colors.map((color, i) => `<button class="option ${i === 0 ? 'selected' : ''}" data-color="${esc(color)}"><i class="color-chip color-${color.toLowerCase()}" aria-hidden="true"></i>${esc(color)}</button>`).join('')}</div></fieldset><fieldset><legend>Size</legend><div class="options sizes">${product.sizes.map((size, i) => `<button class="option ${i === 0 ? 'selected' : ''}" data-size="${size}">${size}</button>`).join('')}</div></fieldset><button class="add-button">Add to bag <span>${money(product.price)}</span></button><p class="secure-note">Secure payments via Paymob · Cards · Wallets</p></div>`;
    show(productModal);
  }
  function addActive() {
    const color = document.querySelector('[data-color].selected')?.dataset.color;
    const size = document.querySelector('[data-size].selected')?.dataset.size;
    const existing = cart.find(line => line.id === active.id && line.color === color && line.size === size);
    if (existing) existing.quantity += 1; else cart.push({ ...active, image: active.colorImages?.[color] || active.image, color, size, quantity: 1 });
    renderCart(); closeAll(); show(drawer);
  }
  function checkout() {
    if (!cart.length) return;
    const amount = cart.reduce((sum, line) => sum + line.price * line.quantity, 0);
    document.querySelector('.checkout-dialog').innerHTML = `<button class="icon-button close-checkout" aria-label="Close checkout">×</button><div class="checkout-progress"><span class="done"></span><span></span><span></span></div><div class="checkout-copy"><p class="eyebrow">Secure Egyptian checkout</p><h2>One final detail.</h2><p>Choose a local payment method. Your payment is only confirmed after Paymob verifies it.</p></div><form class="checkout-form"><div class="two-col"><label>First name<input required name="firstName" autocomplete="given-name"/></label><label>Last name<input required name="lastName" autocomplete="family-name"/></label></div><label>Email<input required type="email" name="email" autocomplete="email"/></label><label>Mobile number<input required name="phone" inputmode="tel" placeholder="01X XXX XXXX" autocomplete="tel"/></label><label>Delivery address<input required name="address" autocomplete="street-address"/></label><div class="pay-method"><p>Pay with</p><label><input type="radio" name="method" value="card" checked/> Cards</label><label><input type="radio" name="method" value="wallet"/> Mobile wallet</label></div><button class="pay-button" type="submit"><span>Continue to secure payment</span><strong>${money(amount)}</strong></button></form><div class="payment-state" hidden></div>`;
    show(checkoutModal);
  }
  function paymentState(state, title, text, retry = false) {
    const form = document.querySelector('.checkout-form'), panel = document.querySelector('.payment-state');
    form.hidden = true; panel.hidden = false; panel.className = `payment-state ${state}`;
    panel.innerHTML = `<div class="status-orb ${state}"><i></i></div><p class="eyebrow">${state === 'failed' ? 'Payment not completed' : 'Secure transaction'}</p><h2>${title}</h2><p>${text}</p>${retry ? '<button class="retry-button">Try again</button>' : ''}`;
  }
  async function startPayment(form) {
    const data = Object.fromEntries(new FormData(form));
    paymentState('processing', 'Preparing your secure payment.', 'We are creating your Paymob payment session.');
    try {
      const response = await fetch('/api/payments/intention', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cart, customer: data }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'We could not start the payment.');
      if (result.demo) {
        cart = []; renderCart();
        paymentState('success', 'Order received — demo mode.', `Your reference is ${result.reference}. No real payment was taken.`);
        return;
      }
      if (!result.checkoutUrl) throw new Error(result.message || 'We could not start the payment.');
      paymentState('pending', 'Waiting for Paymob.', 'A secure payment window will open now. Your order stays pending until the provider verifies it.');
      window.setTimeout(() => { window.location.assign(result.checkoutUrl); }, 700);
    } catch (error) { paymentState('failed', 'Something interrupted the payment.', error.message, true); }
  }
  document.addEventListener('click', event => {
    const card = event.target.closest('.product-card'); if (card && !event.target.closest('a')) { openProduct(products.find(item => item.id === card.dataset.product)); return; }
    if (event.target.closest('.bag')) { show(drawer); return; }
    if (event.target === layer || event.target.closest('.close-cart, .close-product, .close-checkout')) { closeAll(); return; }
    const option = event.target.closest('.option'); if (option) { option.parentElement.querySelectorAll('.option').forEach(el => el.classList.remove('selected')); option.classList.add('selected'); const label = document.querySelector('.selected-color'); if (option.dataset.color && label) { label.textContent = option.dataset.color; const image = document.querySelector('.product-image img'); const colorImage = active?.colorImages?.[option.dataset.color]; if (image && colorImage) { image.src = colorImage; image.alt = `${active.name} in ${option.dataset.color}`; } } return; }
    if (event.target.closest('.add-button')) { addActive(); return; }
    if (event.target.closest('.checkout-button')) { checkout(); return; }
    if (event.target.closest('.retry-button')) { checkout(); return; }
    const remove = event.target.closest('[data-remove]'); if (remove) { cart.splice(Number(remove.dataset.remove), 1); renderCart(); return; }
    const qty = event.target.closest('[data-qty]'); if (qty) { const line = cart[Number(qty.dataset.qty)]; line.quantity += Number(qty.dataset.change); if (line.quantity < 1) cart.splice(Number(qty.dataset.qty), 1); renderCart(); }
  });
  document.addEventListener('submit', event => { if (event.target.matches('.checkout-form')) { event.preventDefault(); startPayment(event.target); } });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') closeAll(); });
  renderCart();
})();
