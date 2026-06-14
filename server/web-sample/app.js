// ─────────────────────────────────────────────────────────────────────────────
// Aurora Demo Store — vanilla hash-routed SPA the BlackBox agents drive.
//
// Routes (hash so deep links + reloads work under the /sample/ static base):
//   #/                       home / product listing
//   #/products               product listing
//   #/products/:slug         product detail (Add to cart)
//   #/cart                   cart: line items, total, promo code
//   #/checkout               checkout form (email, address, card)
//   #/checkout/success?...   order confirmation with a number
//   #/search?q=...           search results
//
// Selectors are stable: data-testid + ARIA roles/labels + exact button text so
// Playwright can target by role/text/test-id rather than brittle CSS.
//
// INTENTIONAL BUG (TC-04): applying ANY promo code — including the invalid
// "NOTREAL99" — wrongly applies a 10% discount and shows NO validation error.
// The newsletter form (TC-05) confirms with a banner whose text is exactly "Done."
// ─────────────────────────────────────────────────────────────────────────────

/* global CATALOG, findProduct, money */

// ── Cart store (in-memory, resets on reload — fine for a per-run agent) ───────

const cart = {
  items: [], // { slug, qty }
  promo: null, // { code, rate }
}

function cartCount() {
  return cart.items.reduce((n, it) => n + it.qty, 0)
}
function cartSubtotal() {
  return cart.items.reduce((sum, it) => {
    const p = findProduct(it.slug)
    return sum + (p ? p.price * it.qty : 0)
  }, 0)
}
function cartDiscount() {
  return cart.promo ? cartSubtotal() * cart.promo.rate : 0
}
function cartTotal() {
  return Math.max(0, cartSubtotal() - cartDiscount())
}
function addToCart(slug, qty = 1) {
  const line = cart.items.find((it) => it.slug === slug)
  if (line) line.qty += qty
  else cart.items.push({ slug, qty })
  syncBadge()
}
function setQty(slug, qty) {
  const line = cart.items.find((it) => it.slug === slug)
  if (!line) return
  line.qty = qty
  if (line.qty <= 0) cart.items = cart.items.filter((it) => it.slug !== slug)
  syncBadge()
}

function syncBadge() {
  const badge = document.querySelector('[data-testid="cart-badge"]')
  if (badge) badge.textContent = String(cartCount())
}

// ── Tiny render helpers ───────────────────────────────────────────────────────

function el(html) {
  const t = document.createElement('template')
  t.innerHTML = html.trim()
  return t.content.firstElementChild
}
function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
function attr(s) {
  return esc(s).replace(/"/g, '&quot;')
}

// ── Routing ───────────────────────────────────────────────────────────────────

function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/'
  const [path, queryStr = ''] = raw.split('?')
  const query = Object.fromEntries(new URLSearchParams(queryStr))
  const segments = path.split('/').filter(Boolean)
  return { path, segments, query }
}

function navigate(to) {
  location.hash = to
}

function render() {
  const view = document.querySelector('[data-testid="view"]')
  if (!view) return
  const { segments, query } = parseHash()
  view.innerHTML = ''

  let node
  if (segments.length === 0) {
    node = viewListing()
  } else if (segments[0] === 'products' && segments[1]) {
    node = viewDetail(segments[1])
  } else if (segments[0] === 'products') {
    node = viewListing()
  } else if (segments[0] === 'cart') {
    node = viewCart()
  } else if (segments[0] === 'checkout' && segments[1] === 'success') {
    node = viewConfirmation(query)
  } else if (segments[0] === 'checkout') {
    node = viewCheckout()
  } else if (segments[0] === 'search') {
    node = viewSearch(query.q || '')
  } else {
    node = viewNotFound()
  }

  view.appendChild(node)
  syncBadge()
  window.scrollTo(0, 0)
}

// ── Views ─────────────────────────────────────────────────────────────────────

function viewListing() {
  const wrap = el(`
    <section data-testid="page-products" aria-label="Product listing">
      <h1 class="h1">Shop everything</h1>
      <p class="lede">Lighting, audio and desk essentials for a calmer workspace.</p>
      <div class="product-grid" role="list"></div>
    </section>
  `)
  const grid = wrap.querySelector('.product-grid')
  for (const p of CATALOG) {
    const card = el(`
      <a class="product-card" role="listitem"
         data-testid="product-card"
         data-slug="${attr(p.slug)}"
         href="#/products/${attr(p.slug)}"
         aria-label="${attr(p.name)}">
        <img class="thumb" src="${attr(p.img)}" alt="${attr(p.name)}" />
        <div class="body">
          <p class="name">${esc(p.name)}</p>
          <p class="price">${esc(money(p.price))}</p>
          <p class="blurb">${esc(p.blurb)}</p>
        </div>
      </a>
    `)
    grid.appendChild(card)
  }
  return wrap
}

function viewDetail(slug) {
  const p = findProduct(slug)
  if (!p) return viewNotFound()
  const node = el(`
    <section class="detail" data-testid="page-product-detail" data-slug="${attr(p.slug)}"
             aria-label="${attr(p.name)}">
      <div class="media">
        <img class="thumb" src="${attr(p.img)}" alt="${attr(p.name)}" />
      </div>
      <div class="info">
        <a class="btn-ghost" href="#/products">&larr; Back to shop</a>
        <h1 data-testid="product-title">${esc(p.name)}</h1>
        <p class="price" data-testid="product-price">${esc(money(p.price))}</p>
        <p class="desc">${esc(p.desc)}</p>
        <button type="button" data-testid="add-to-cart">Add to cart</button>
        <div class="newsletter-status" aria-live="polite" data-testid="add-status"></div>
      </div>
    </section>
  `)
  node.querySelector('[data-testid="add-to-cart"]').addEventListener('click', () => {
    addToCart(p.slug, 1)
    const status = node.querySelector('[data-testid="add-status"]')
    status.innerHTML =
      `<div class="banner success" role="status">Added to cart. ` +
      `<a href="#/cart">View cart</a></div>`
  })
  return node
}

function viewCart() {
  if (cart.items.length === 0) {
    return el(`
      <section class="panel empty-state" data-testid="page-cart" aria-label="Cart">
        <h2 data-testid="cart-empty">Your cart is empty</h2>
        <p>Browse the shop to add something you love.</p>
        <a class="btn" href="#/products" data-testid="continue-shopping">Continue shopping</a>
      </section>
    `)
  }

  const wrap = el(`
    <section data-testid="page-cart" aria-label="Cart">
      <h1 class="h1">Your cart</h1>
      <div class="panel">
        <div data-testid="cart-lines"></div>
        <div class="promo">
          <input type="text" aria-label="Promo code" placeholder="Promo code"
                 data-testid="promo-input" />
          <button type="button" data-testid="apply-promo">Apply</button>
        </div>
        <div class="newsletter-status" aria-live="polite" data-testid="promo-status"></div>
        <div class="summary" data-testid="cart-summary"></div>
        <div style="margin-top:18px; display:flex; gap:10px;">
          <a class="btn-secondary btn" href="#/products">Continue shopping</a>
          <a class="btn" href="#/checkout" data-testid="go-to-checkout">Checkout</a>
        </div>
      </div>
    </section>
  `)

  const lines = wrap.querySelector('[data-testid="cart-lines"]')
  for (const it of cart.items) {
    const p = findProduct(it.slug)
    if (!p) continue
    const line = el(`
      <div class="cart-line" data-testid="cart-line" data-slug="${attr(p.slug)}">
        <div class="ci-thumb"><img src="${attr(p.img)}" alt="${attr(p.name)}" /></div>
        <div>
          <div class="ci-name" data-testid="cart-line-name">${esc(p.name)}</div>
          <div class="ci-meta" data-testid="cart-line-price">${esc(money(p.price))} each</div>
        </div>
        <div class="qty" aria-label="Quantity for ${attr(p.name)}">
          <button type="button" data-testid="qty-dec" aria-label="Decrease quantity">&minus;</button>
          <span class="count" data-testid="cart-line-qty">${it.qty}</span>
          <button type="button" data-testid="qty-inc" aria-label="Increase quantity">+</button>
        </div>
        <div class="ci-line-total" data-testid="cart-line-total">${esc(money(p.price * it.qty))}</div>
      </div>
    `)
    line.querySelector('[data-testid="qty-inc"]').addEventListener('click', () => {
      setQty(it.slug, it.qty + 1)
      render()
    })
    line.querySelector('[data-testid="qty-dec"]').addEventListener('click', () => {
      setQty(it.slug, it.qty - 1)
      render()
    })
    lines.appendChild(line)
  }

  renderSummary(wrap.querySelector('[data-testid="cart-summary"]'))

  // Promo apply — INTENTIONAL BUG: any code applies 10% off, no validation.
  wrap.querySelector('[data-testid="apply-promo"]').addEventListener('click', () => {
    const input = wrap.querySelector('[data-testid="promo-input"]')
    const code = (input.value || '').trim()
    const status = wrap.querySelector('[data-testid="promo-status"]')
    if (!code) {
      status.innerHTML = ''
      return
    }
    // BUG: should validate the code; instead it blindly grants a discount and
    // never surfaces an error for an invalid code like "NOTREAL99".
    cart.promo = { code, rate: 0.1 }
    status.innerHTML =
      `<div class="banner success" role="status" data-testid="promo-applied">` +
      `Promo "${esc(code)}" applied — 10% off.</div>`
    renderSummary(wrap.querySelector('[data-testid="cart-summary"]'))
  })

  return wrap
}

function renderSummary(host) {
  if (!host) return
  const sub = cartSubtotal()
  const disc = cartDiscount()
  host.innerHTML = `
    <div class="summary-row">
      <span>Subtotal</span>
      <span data-testid="cart-subtotal">${esc(money(sub))}</span>
    </div>
    ${
      cart.promo
        ? `<div class="summary-row">
             <span>Discount (${esc(cart.promo.code)})</span>
             <span data-testid="cart-discount">&minus;${esc(money(disc))}</span>
           </div>`
        : ''
    }
    <div class="summary-row total">
      <span>Total</span>
      <span data-testid="cart-total">${esc(money(cartTotal()))}</span>
    </div>
  `
}

function viewCheckout() {
  if (cart.items.length === 0) {
    return el(`
      <section class="panel empty-state" data-testid="page-checkout" aria-label="Checkout">
        <h2>Nothing to check out</h2>
        <p>Your cart is empty.</p>
        <a class="btn" href="#/products">Continue shopping</a>
      </section>
    `)
  }

  const node = el(`
    <section data-testid="page-checkout" aria-label="Checkout">
      <h1 class="h1">Checkout</h1>
      <form class="checkout" data-testid="checkout-form" novalidate>
        <div>
          <fieldset>
            <legend>Contact</legend>
            <div class="field">
              <label for="co-email">Email</label>
              <input id="co-email" name="email" type="email"
                     data-testid="checkout-email" aria-label="Email"
                     autocomplete="email" required />
            </div>
          </fieldset>
          <fieldset>
            <legend>Shipping address</legend>
            <div class="field">
              <label for="co-name">Full name</label>
              <input id="co-name" name="name" type="text"
                     data-testid="checkout-name" aria-label="Full name" required />
            </div>
            <div class="field">
              <label for="co-address">Address</label>
              <input id="co-address" name="address" type="text"
                     data-testid="checkout-address" aria-label="Address" required />
            </div>
            <div class="row-2">
              <div class="field">
                <label for="co-city">City</label>
                <input id="co-city" name="city" type="text"
                       data-testid="checkout-city" aria-label="City" required />
              </div>
              <div class="field">
                <label for="co-zip">ZIP / Postcode</label>
                <input id="co-zip" name="zip" type="text"
                       data-testid="checkout-zip" aria-label="ZIP" required />
              </div>
            </div>
          </fieldset>
          <fieldset>
            <legend>Payment</legend>
            <div class="field">
              <label for="co-card">Card number</label>
              <input id="co-card" name="card" type="text" inputmode="numeric"
                     data-testid="checkout-card" aria-label="Card number"
                     placeholder="4242 4242 4242 4242" autocomplete="cc-number" required />
              <div class="field-error" data-testid="card-error" hidden></div>
            </div>
            <div class="row-2">
              <div class="field">
                <label for="co-exp">Expiry</label>
                <input id="co-exp" name="exp" type="text"
                       data-testid="checkout-exp" aria-label="Expiry" placeholder="12 / 28" />
              </div>
              <div class="field">
                <label for="co-cvc">CVC</label>
                <input id="co-cvc" name="cvc" type="text"
                       data-testid="checkout-cvc" aria-label="CVC" placeholder="123" />
              </div>
            </div>
          </fieldset>
          <div class="banner error" data-testid="checkout-error" hidden role="alert"></div>
          <button type="submit" data-testid="place-order">Place order</button>
        </div>
        <aside class="panel" aria-label="Order summary">
          <h3 style="margin-top:0;">Order summary</h3>
          <div class="summary" data-testid="checkout-summary"></div>
        </aside>
      </form>
    </section>
  `)

  renderSummary(node.querySelector('[data-testid="checkout-summary"]'))

  const form = node.querySelector('[data-testid="checkout-form"]')
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    handleCheckoutSubmit(node, form)
  })
  return node
}

function handleCheckoutSubmit(node, form) {
  const cardInput = node.querySelector('[data-testid="checkout-card"]')
  const cardErr = node.querySelector('[data-testid="card-error"]')
  const formErr = node.querySelector('[data-testid="checkout-error"]')
  const email = node.querySelector('[data-testid="checkout-email"]').value.trim()
  const rawCard = (cardInput.value || '').replace(/\s+/g, '')

  // Reset error states.
  cardInput.classList.remove('invalid')
  cardErr.hidden = true
  cardErr.textContent = ''
  formErr.hidden = true
  formErr.textContent = ''

  // Minimal required-field gate (kept lenient so card cases are the focus).
  if (!email) {
    formErr.textContent = 'Please enter your email to continue.'
    formErr.hidden = false
    return
  }

  // Card validation:
  //  - 4242 4242 4242 4242  → accepted (test success card)
  //  - 1111 1111 1111 1111  → rejected with an inline field error (TC-07)
  //  - anything else        → generic invalid-card inline error
  const SUCCESS_CARD = '4242424242424242'
  if (rawCard === SUCCESS_CARD) {
    const orderNo = makeOrderNumber()
    cart.items = []
    cart.promo = null
    syncBadge()
    navigate(`/checkout/success?order=${encodeURIComponent(orderNo)}&email=${encodeURIComponent(email)}`)
    return
  }

  // Rejected / invalid card → stay on /checkout, show inline error, order NOT placed.
  cardInput.classList.add('invalid')
  cardErr.textContent =
    rawCard === '1111111111111111'
      ? 'This card number is invalid. Please use a valid card.'
      : 'Invalid card number. Use the test card 4242 4242 4242 4242.'
  cardErr.hidden = false
  cardInput.focus()
}

function makeOrderNumber() {
  const n = Math.floor(10000 + Math.random() * 89999)
  return `DS-${n}`
}

function viewConfirmation(query) {
  const order = query.order || 'DS-00000'
  const email = query.email || ''
  return el(`
    <section class="panel confirmation" data-testid="page-confirmation"
             aria-label="Order confirmation">
      <div class="check" aria-hidden="true">✓</div>
      <h1 style="margin:0 0 6px;">Thank you — your order is confirmed</h1>
      <p>Confirmation number</p>
      <p class="order-no" data-testid="order-number">${esc(order)}</p>
      ${
        email
          ? `<p style="color:var(--muted);">A receipt is on its way to ${esc(email)}.</p>`
          : ''
      }
      <p style="margin-top:18px;"><a class="btn" href="#/products">Continue shopping</a></p>
    </section>
  `)
}

function viewSearch(qRaw) {
  const q = String(qRaw || '').trim()
  const ql = q.toLowerCase()
  const results = !ql
    ? []
    : CATALOG.filter(
        (p) =>
          p.name.toLowerCase().includes(ql) ||
          p.blurb.toLowerCase().includes(ql) ||
          p.keywords.some((k) => k.includes(ql)),
      )

  const wrap = el(`
    <section data-testid="page-search" aria-label="Search results">
      <h1 class="h1">Search results</h1>
      <p class="search-meta" data-testid="search-meta">
        ${
          q
            ? `${results.length} result${results.length === 1 ? '' : 's'} for &ldquo;${esc(q)}&rdquo;`
            : 'Type a search above to find products.'
        }
      </p>
      <div class="product-grid" role="list" data-testid="search-results"></div>
    </section>
  `)

  const grid = wrap.querySelector('[data-testid="search-results"]')
  if (q && results.length === 0) {
    grid.replaceWith(
      el(`<div class="empty-state" data-testid="search-empty">
            <h2>No matches</h2><p>We couldn't find anything for &ldquo;${esc(q)}&rdquo;.</p>
          </div>`),
    )
  } else {
    for (const p of results) {
      grid.appendChild(
        el(`
          <a class="product-card" role="listitem"
             data-testid="search-result"
             data-slug="${attr(p.slug)}"
             href="#/products/${attr(p.slug)}"
             aria-label="${attr(p.name)}">
            <img class="thumb" src="${attr(p.img)}" alt="${attr(p.name)}" />
            <div class="body">
              <p class="name" data-testid="search-result-name">${esc(p.name)}</p>
              <p class="price">${esc(money(p.price))}</p>
            </div>
          </a>
        `),
      )
    }
  }
  return wrap
}

function viewNotFound() {
  return el(`
    <section class="panel empty-state" data-testid="page-not-found">
      <h2>Page not found</h2>
      <a class="btn" href="#/products">Back to shop</a>
    </section>
  `)
}

// ── Header search + newsletter wiring (live for the whole app lifetime) ────────

function wireChrome() {
  const searchForm = document.querySelector('[data-testid="search-form"]')
  if (searchForm) {
    searchForm.addEventListener('submit', (e) => {
      e.preventDefault()
      const input = searchForm.querySelector('[data-testid="search-input"]')
      const q = (input.value || '').trim()
      navigate(`/search?q=${encodeURIComponent(q)}`)
    })
  }

  const news = document.querySelector('[data-testid="newsletter-form"]')
  if (news) {
    news.addEventListener('submit', (e) => {
      e.preventDefault()
      const status = document.querySelector('[data-testid="newsletter-status"]')
      // On-brand-judgment case (TC-05): the form succeeds, but the confirmation
      // text is intentionally terse — exactly "Done." — for the agent to escalate.
      status.innerHTML =
        `<div class="banner success" role="status" data-testid="newsletter-confirmation">Done.</div>`
    })
  }
}

// ── Boot ──────────────────────────────────────────────────────────────────────

window.addEventListener('hashchange', render)
window.addEventListener('DOMContentLoaded', () => {
  wireChrome()
  if (!location.hash) location.hash = '/'
  render()
})
