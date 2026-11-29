import { Link } from 'react-router-dom'
import { ContourPortrait } from '@/components/brand/ContourPortrait'

export function NotFoundPage() {
  return (
    <div
      className="aph-rise"
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))',
        gap: 40,
        alignItems: 'center',
        paddingTop: 28,
      }}
    >
      <div>
        <div className="eyebrow">404 · Not found</div>
        <h1
          style={{
            font: '400 clamp(44px, 6vw, 84px)/1 var(--serif)',
            letterSpacing: '-0.02em',
            margin: '16px 0 18px',
          }}
        >
          Nothing recorded here.
        </h1>
        <p style={{ color: 'var(--ink-2)', maxWidth: '46ch', marginBottom: 24 }}>
          That route does not exist or the case link has expired.
        </p>
        <Link className="aph-btn primary" to="/">
          Return to Analyze →
        </Link>
      </div>

      <ContourPortrait
        mode="surface"
        interactive={false}
        captionLeft="Aphrodite"
        captionRight="Archive"
        className="w-full max-w-[380px] justify-self-center"
      />
    </div>
  )
}
