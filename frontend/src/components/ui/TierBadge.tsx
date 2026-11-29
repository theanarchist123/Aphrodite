export type RiskTier = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'

export function TierBadge({ tier, label }: { tier: RiskTier; label?: string }) {
  return <span className={`tier-badge ${tier}`}>{label ?? tier}</span>
}
