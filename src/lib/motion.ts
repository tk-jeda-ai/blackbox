// Shared motion tokens — the spine of the app's animation language.
// Motion communicates state, never decorates (Val Head / Material). Durations:
// micro 120–160ms, transitions 200–240ms, hero reveals 360–500ms.

import type { Transition, Variants } from 'motion/react'

export const ease = {
  /** primary — entrances, reveals (expo-out, the "Apple settle") */
  out: [0.16, 1, 0.3, 1] as [number, number, number, number],
  /** things moving in place (reorders) */
  inOut: [0.65, 0, 0.35, 1] as [number, number, number, number],
}

export const dur = { fast: 0.14, base: 0.22, slow: 0.36, reveal: 0.5 }

export const spring: Transition = { type: 'spring', stiffness: 520, damping: 32, mass: 0.9 }
export const springSoft: Transition = { type: 'spring', stiffness: 260, damping: 26 }

/** Standard staggered list container + child. */
export const listContainer: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.05, delayChildren: 0.04 } },
}

export const listItem: Variants = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { duration: dur.base, ease: ease.out } },
}

/** Fade+rise used for panels and reveals. */
export const rise: Variants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: dur.slow, ease: ease.out } },
}
