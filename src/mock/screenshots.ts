// Faked browser screenshots as inline SVG data URIs — no network, no binary assets.
// Each renders a tiny "browser window" with a colored chrome bar and a label.

type Tone = 'neutral' | 'success' | 'error' | 'warning'

const toneColors: Record<Tone, { bar: string; accent: string }> = {
  neutral: { bar: '#e2e8f0', accent: '#94a3b8' },
  success: { bar: '#dcfce7', accent: '#22c55e' },
  error: { bar: '#fee2e2', accent: '#ef4444' },
  warning: { bar: '#fef3c7', accent: '#f59e0b' },
}

export function fakeScreenshot(label: string, tone: Tone = 'neutral'): string {
  const { bar, accent } = toneColors[tone]
  const safe = label.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
  <rect width="640" height="400" fill="#ffffff"/>
  <rect width="640" height="48" fill="${bar}"/>
  <circle cx="24" cy="24" r="6" fill="#f87171"/>
  <circle cx="44" cy="24" r="6" fill="#fbbf24"/>
  <circle cx="64" cy="24" r="6" fill="#34d399"/>
  <rect x="92" y="14" width="520" height="20" rx="10" fill="#ffffff" opacity="0.7"/>
  <text x="104" y="29" font-family="ui-monospace, monospace" font-size="12" fill="#64748b">app.demo.store</text>
  <rect x="40" y="88" width="240" height="20" rx="4" fill="#0f172a" opacity="0.85"/>
  <rect x="40" y="124" width="560" height="12" rx="4" fill="#e2e8f0"/>
  <rect x="40" y="146" width="520" height="12" rx="4" fill="#e2e8f0"/>
  <rect x="40" y="168" width="480" height="12" rx="4" fill="#e2e8f0"/>
  <rect x="40" y="220" width="260" height="120" rx="8" fill="${bar}"/>
  <rect x="320" y="220" width="280" height="120" rx="8" fill="#f1f5f9"/>
  <rect x="40" y="356" width="160" height="28" rx="6" fill="${accent}"/>
  <text x="320" y="${label.length > 36 ? 280 : 286}" font-family="ui-sans-serif, system-ui" font-size="15" font-weight="600" fill="${accent}" text-anchor="middle">${safe}</text>
</svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}
