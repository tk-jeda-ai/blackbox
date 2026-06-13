import { useEffect, useRef, useState } from 'react'

/**
 * Reveal an array one item at a time on a timer — used to fake "AI is exploring…"
 * streaming. Returns the slice revealed so far. Calls onDone once when complete.
 */
export function useTimedReveal<T>(
  items: T[],
  { intervalMs = 600, enabled = true, onDone }: { intervalMs?: number; enabled?: boolean; onDone?: () => void } = {},
) {
  const [count, setCount] = useState(0)
  const onDoneRef = useRef(onDone)
  const total = items.length

  // Keep the latest onDone without retriggering the timer effect.
  useEffect(() => {
    onDoneRef.current = onDone
  }, [onDone])

  useEffect(() => {
    if (!enabled || total === 0) return
    let i = 0
    const id = window.setInterval(() => {
      i += 1
      setCount(i)
      if (i >= total) {
        window.clearInterval(id)
        onDoneRef.current?.()
      }
    }, intervalMs)
    return () => window.clearInterval(id)
  }, [enabled, total, intervalMs])

  return { revealed: items.slice(0, count), done: count >= total && total > 0, count }
}
