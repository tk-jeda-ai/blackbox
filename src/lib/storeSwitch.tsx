// ─────────────────────────────────────────────────────────────────────────────
// storeSwitch — one switch to flip the whole app between the mock and the real
// (REST + WebSocket) backend, WITHOUT touching any screen.
//
// Wiring (do this when ready to go live; the mock stays the default):
//   1. In .env (or .env.local) set  VITE_API=real  to use the Node backend at
//      VITE_API_BASE (default http://localhost:8787). Leave it unset for mock.
//   2. In vite.config.ts add the shared-types alias:  '@shared' -> '../shared'.
//   3. In src/App.tsx replace `import { StoreProvider } from '@/lib/store'`
//      with `import { StoreProvider, useStore } from '@/lib/storeSwitch'` (and
//      drop the direct '@/lib/store' import). Screens keep importing useStore
//      from wherever you re-export it — see note below; no screen body changes.
// ─────────────────────────────────────────────────────────────────────────────

import { StoreProvider as MockStoreProvider, useStore as useMockStore } from './store'
import { ApiStoreProvider, useApiStore } from './apiStore'

// Opt-in flag: the real backend is used only when VITE_API === 'real'.
const USE_REAL = (import.meta.env.VITE_API as string | undefined) === 'real'

/**
 * Drop-in replacement for the mock StoreProvider. Renders the real
 * ApiStoreProvider when VITE_API === 'real', otherwise the mock provider.
 * Same children, same interface — screens are agnostic to which is mounted.
 */
export function StoreProvider({ children }: { children: React.ReactNode }) {
  if (USE_REAL) return <ApiStoreProvider>{children}</ApiStoreProvider>
  return <MockStoreProvider>{children}</MockStoreProvider>
}

/**
 * useStore — resolves to whichever store is active. Both stores implement the
 * identical StoreValue interface, so callers can't tell them apart. The flag is
 * a build-time constant, so the unused hook's context is never read at runtime.
 */
export const useStore = USE_REAL ? useApiStore : useMockStore

// Re-export for convenience so call-sites can import the flag if they want to
// branch (e.g. show a "live backend" badge) without re-reading import.meta.env.
export { USE_REAL }
