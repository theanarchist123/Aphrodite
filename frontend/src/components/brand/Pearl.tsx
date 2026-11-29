export function Pearl({ size = 22 }: { size?: number }) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        flex: 'none',
        display: 'inline-block',
        background:
          'radial-gradient(circle at 34% 30%, #fff 0 8%, transparent 30%), conic-gradient(from 200deg, #FFC9DC, #CBB4FF, #A8DEFF, #BFF5DE, #FFE9C4, #FFC9DC)',
        boxShadow:
          '0 0 18px rgba(205, 187, 255, 0.45), inset -3px -4px 8px rgba(40, 20, 80, 0.35)',
      }}
    />
  )
}
