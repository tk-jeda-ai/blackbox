import { ImageOff } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { dur, ease } from '@/lib/motion'
import { cn } from '@/lib/utils'

export function EvidenceThumb({
  src,
  alt = 'Evidence screenshot',
  className,
  onClick,
  caseId,
  label,
}: {
  src?: string
  alt?: string
  className?: string
  onClick?: () => void
  /** Case this evidence belongs to — used to build the button's accessible name. */
  caseId?: string
  /** Full override for the button's accessible name. */
  label?: string
}) {
  const reduce = useReducedMotion()
  // The button wraps only an image, so give it an explicit accessible name
  // instead of leaving it to the (decorative) screenshot alt text (P1-15).
  const buttonLabel = label ?? (caseId ? `Open evidence for ${caseId}` : 'Open evidence')

  if (!src) {
    return (
      <div
        className={cn(
          'flex h-9 w-14 items-center justify-center rounded-md border border-dashed border-border text-muted-foreground',
          className,
        )}
        title="No evidence yet"
      >
        <ImageOff className="h-3.5 w-3.5" />
      </div>
    )
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={buttonLabel}
      className={cn(
        'group relative h-9 w-14 overflow-hidden rounded-md border border-border transition-shadow hover:ring-2 hover:ring-ring',
        className,
      )}
      title={buttonLabel}
    >
      {/* evidence "develops" — the screenshot resolves out of the placeholder */}
      <AnimatePresence initial={!reduce}>
        <motion.img
          key={src}
          src={src}
          alt={alt}
          className="h-full w-full object-cover"
          initial={reduce ? false : { opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: dur.base, ease: ease.out }}
        />
      </AnimatePresence>
    </button>
  )
}
