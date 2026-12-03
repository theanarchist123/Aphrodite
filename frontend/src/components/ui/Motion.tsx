import { AnimatePresence, animate, motion, useInView, useReducedMotion } from 'motion/react'
import { Moon, Sun } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation, useOutlet } from 'react-router-dom'
import { useTheme } from '@/lib/theme'

export const EASE_OUT = [0.22, 1, 0.36, 1] as const

/** Route outlet with a soft blur-and-rise between pages, and staggered blocks inside. */
export function AnimatedOutlet({ className = '' }: { className?: string }) {
  const outlet = useOutlet()
  const { pathname } = useLocation()
  const reduce = useReducedMotion()

  return (
    <motion.div
      key={pathname}
      className={`aph-stage ${className}`}
      initial={reduce ? false : { opacity: 0, y: 10, filter: 'blur(6px)' }}
      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      transition={{ duration: 0.45, ease: EASE_OUT }}
    >
      {outlet}
    </motion.div>
  )
}

/** Fades a block in when it scrolls into view. */
export function Reveal({
  children,
  delay = 0,
  className = '',
  y = 18,
}: {
  children: ReactNode
  delay?: number
  className?: string
  y?: number
}) {
  const reduce = useReducedMotion()
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y, filter: 'blur(6px)' }}
      whileInView={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.7, delay, ease: EASE_OUT }}
    >
      {children}
    </motion.div>
  )
}

/** Round theme switch: the sun and moon swap with a turn. */
export function ThemeToggle({ className = '' }: { className?: string }) {
  const { theme, toggleTheme } = useTheme()
  const dark = theme === 'dark'
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
      title={dark ? 'Porcelain (light)' : 'Obsidian (dark)'}
      className={`relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--line-2)] bg-[var(--panel)] text-[var(--ink-2)] shadow-[var(--shadow-sm)] hover:text-[var(--ink)] hover:border-[var(--ink-3)] active:scale-95 overflow-hidden ${className}`}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={theme}
          initial={{ rotate: -90, opacity: 0, scale: 0.6 }}
          animate={{ rotate: 0, opacity: 1, scale: 1 }}
          exit={{ rotate: 90, opacity: 0, scale: 0.6 }}
          transition={{ duration: 0.3, ease: EASE_OUT }}
          className="inline-flex"
        >
          {dark ? <Moon size={15} /> : <Sun size={15} />}
        </motion.span>
      </AnimatePresence>
    </button>
  )
}

/** Counts a number up when it scrolls into view. Keeps any suffix, e.g. "4.5d". */
export function CountUp({ value, className = '' }: { value: number | string; className?: string }) {
  const reduce = useReducedMotion()
  const text = String(value)
  const match = text.match(/^(-?\d+(?:\.\d+)?)(.*)$/)
  const target = match ? parseFloat(match[1]!) : NaN
  const suffix = match ? match[2]! : ''
  const decimals = match && match[1]!.includes('.') ? match[1]!.split('.')[1]!.length : 0
  const [shown, setShown] = useState(reduce || Number.isNaN(target) ? target : 0)
  const ref = useRef<HTMLSpanElement>(null)
  const inView = useInView(ref, { once: true, margin: '-40px' })

  useEffect(() => {
    if (!inView || reduce || Number.isNaN(target)) return
    const controls = animate(0, target, {
      duration: 1.1,
      ease: EASE_OUT,
      onUpdate: (v) => setShown(v),
    })
    return () => controls.stop()
  }, [inView, reduce, target])

  if (Number.isNaN(target)) return <span className={className}>{text}</span>
  return (
    <span ref={ref} className={className}>
      {shown.toFixed(decimals)}
      {suffix}
    </span>
  )
}

/** A bar that grows from the left when it scrolls into view. */
export function GrowBar({ pct, delay = 0, className = '' }: { pct: number; delay?: number; className?: string }) {
  const reduce = useReducedMotion()
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { width: 0 }}
      whileInView={{ width: `${pct}%` }}
      viewport={{ once: true }}
      transition={{ duration: 1, delay, ease: EASE_OUT }}
    />
  )
}
