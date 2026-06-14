// ─────────────────────────────────────────────────────────────────────────────
// Aurora Demo Store — seeded catalog + a self-contained SVG product-image helper.
// No build step, no network images: each product image is an inline data-URL SVG
// so Playwright screenshots are deterministic and the store works fully offline.
// ─────────────────────────────────────────────────────────────────────────────

/** Build a soft gradient SVG "photo" for a product, returned as a data URL. */
function productImage(label, from, to) {
  const safe = String(label).replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="400" height="300">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="${from}"/>
          <stop offset="1" stop-color="${to}"/>
        </linearGradient>
      </defs>
      <rect width="400" height="300" fill="${from}"/>
      <rect width="400" height="300" fill="url(#g)" opacity="0.9"/>
      <circle cx="300" cy="80" r="120" fill="#ffffff" opacity="0.10"/>
      <circle cx="90" cy="230" r="90" fill="#000000" opacity="0.06"/>
      <text x="24" y="276" font-family="Inter, system-ui, sans-serif"
            font-size="20" font-weight="700" fill="#ffffff" opacity="0.92">${safe}</text>
    </svg>`
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg.trim())
}

// The "hero" product TC-01..TC-04 reference by name. The slug is stable.
const CATALOG = [
  {
    slug: 'aurora-lamp',
    name: 'Aurora desk lamp',
    price: 89.0,
    blurb: 'Warm, dimmable LED desk lamp with a brushed-aluminium arm.',
    desc:
      'The Aurora desk lamp pairs a fully dimmable warm-white LED with a weighted ' +
      'brushed-aluminium base and a smooth articulating arm. Touch controls, a USB-C ' +
      'charging port, and a 20,000-hour rated panel make it an easy desk upgrade.',
    img: productImage('Aurora desk lamp', '#7c6cf0', '#22d3ee'),
    keywords: ['lamp', 'light', 'desk', 'aurora', 'led'],
  },
  {
    slug: 'halo-floor-lamp',
    name: 'Halo floor lamp',
    price: 159.0,
    blurb: 'Slim standing lamp with an ambient halo ring and dimmer.',
    desc:
      'A slim, floor-standing lamp with a soft halo diffuser ring. Stepless dimming ' +
      'and a low-profile base that tucks neatly beside a sofa or reading chair.',
    img: productImage('Halo floor lamp', '#f59e0b', '#ef4444'),
    keywords: ['lamp', 'light', 'floor', 'halo', 'standing'],
  },
  {
    slug: 'nimbus-headphones',
    name: 'Nimbus wireless headphones',
    price: 199.0,
    blurb: 'Over-ear ANC headphones with 40-hour battery life.',
    desc:
      'Plush over-ear wireless headphones with adaptive active noise cancellation, ' +
      'multipoint Bluetooth, and a 40-hour battery. Folds flat for travel.',
    img: productImage('Nimbus headphones', '#0ea5e9', '#6366f1'),
    keywords: ['headphones', 'audio', 'wireless', 'nimbus', 'anc'],
  },
  {
    slug: 'terra-mug',
    name: 'Terra ceramic mug',
    price: 24.0,
    blurb: 'Hand-glazed 12oz stoneware mug in a matte earth tone.',
    desc:
      'A chunky, hand-glazed 12oz stoneware mug with a comfortable thumb rest. ' +
      'Dishwasher and microwave safe. Each piece varies slightly in glaze.',
    img: productImage('Terra ceramic mug', '#16a34a', '#84cc16'),
    keywords: ['mug', 'ceramic', 'kitchen', 'terra', 'coffee'],
  },
]

const PRODUCTS_BY_SLUG = Object.fromEntries(CATALOG.map((p) => [p.slug, p]))

function findProduct(slug) {
  return PRODUCTS_BY_SLUG[slug] || null
}

function money(n) {
  return '$' + Number(n).toFixed(2)
}
