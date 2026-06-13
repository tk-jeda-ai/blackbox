import { AnimatePresence, motion } from 'motion/react'
import { MousePointer2 } from 'lucide-react'
import { ease } from '@/lib/motion'

export function CursorLayer({
  target,
  ripple,
  held,
}: {
  target: { x: number; y: number }
  ripple: number | null // frameKey of the active ripple, or null
  held: boolean
}) {
  return (
    <div className="pointer-events-none absolute inset-0 z-20">
      {/* The cursor sprite */}
      <motion.div
        className="absolute"
        initial={false}
        animate={{
          left: `${target.x * 100}%`,
          top: `${target.y * 100}%`,
          scale: held ? 0.85 : 1,
          opacity: held ? 0.6 : 1,
        }}
        transition={{ duration: 0.4, ease: ease.inOut }}
      >
        <MousePointer2
          className="h-5 w-5 -translate-x-px -translate-y-px fill-agent text-agent drop-shadow-[0_1px_3px_rgba(0,0,0,0.4)]"
          strokeWidth={1.5}
        />
      </motion.div>

      {/* The click ripple — an expanding ring in the agent color */}
      <AnimatePresence>
        {ripple !== null && !held && (
          <motion.span
            key={ripple}
            className="absolute h-10 w-10 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-agent"
            style={{ left: `${target.x * 100}%`, top: `${target.y * 100}%` }}
            initial={{ scale: 0.3, opacity: 0.7 }}
            animate={{ scale: 1.8, opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.55, ease: ease.out }}
          />
        )}
      </AnimatePresence>
    </div>
  )
}
