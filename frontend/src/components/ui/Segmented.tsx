import { motion } from 'motion/react'
import { useId } from 'react'

/** Pill tabs with a sliding highlight. */
export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: Array<{ value: T; label: string; count?: number }>
  value: T
  onChange: (v: T) => void
  label: string
}) {
  const id = useId()
  return (
    <div
      role="tablist"
      aria-label={label}
      className="inline-flex flex-wrap items-center gap-0.5 rounded-2xl border border-[var(--line)] bg-[var(--panel-2)] p-1"
    >
      {options.map((o) => {
        const on = o.value === value
        return (
          <button
            key={String(o.value)}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(o.value)}
            className={`relative rounded-xl px-3.5 py-1.5 text-[13px] ${on ? 'text-[var(--ink)] font-medium' : 'text-[var(--ink-3)] hover:text-[var(--ink)]'}`}
          >
            {on && (
              <motion.span
                layoutId={`seg-${id}`}
                className="absolute inset-0 rounded-xl bg-[var(--panel)] border border-[var(--line)] shadow-[var(--shadow-sm)]"
                transition={{ type: 'spring', stiffness: 450, damping: 36 }}
              />
            )}
            <span className="relative inline-flex items-center gap-1.5">
              {o.label}
              {o.count != null && (
                <span className="font-mono text-[11px] text-[var(--ink-3)]">{o.count}</span>
              )}
            </span>
          </button>
        )
      })}
    </div>
  )
}
