// A deterministic target in 0..1 space for a given frameKey, so the cursor moves
// believably but reproducibly. Click/type actions get a ripple at the same spot.
export function cursorTarget(frameKey: number): { x: number; y: number } {
  // Cheap deterministic hash → spread across the page's interactive band.
  const a = (frameKey * 2654435761) >>> 0
  const x = 0.18 + ((a % 1000) / 1000) * 0.64
  const y = 0.32 + (((a >> 10) % 1000) / 1000) * 0.46
  return { x, y }
}
