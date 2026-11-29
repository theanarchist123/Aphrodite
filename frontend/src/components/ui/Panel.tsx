import type { ReactNode } from 'react'

export function Panel({
  title,
  note,
  right,
  id,
  className = '',
  children,
}: {
  title?: string
  note?: string
  right?: ReactNode
  id?: string
  className?: string
  children: ReactNode
}) {
  return (
    <section id={id} className={`aph-panel ${className}`}>
      {(title || note || right) && (
        <div className="aph-panel-head">
          {title ? <h3>{title}</h3> : <span />}
          {right ?? (note ? <span className="note">{note}</span> : null)}
        </div>
      )}
      {children}
    </section>
  )
}
