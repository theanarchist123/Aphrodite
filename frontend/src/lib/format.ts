const KNOWN: Record<string, string> = {
  CHALLENGE_SENT: 'Challenge sent',
  UNDER_REVIEW: 'Under review',
  in_doubt: 'In doubt',
  doubt_resolved_kintsugi: 'Doubt resolved with a gold seam',
  id_anchor_confirmed: 'ID anchor confirmed',
  identity_voice_mismatch: 'Voice mismatch',
  identity_face_mismatch: 'Face mismatch',
  identity_anchor_mismatch: 'ID photo mismatch',
  identity_shared: 'Same person in another case',
  identity_handover_mismatch: 'Day One mismatch',
  handover_mismatch: 'Day One mismatch',
  presence_failed: 'Presence check failed',
  presence_synthetic: 'Synthetic media flagged',
  human_concern: 'Interviewer concern',
  ability_contradiction: 'Claim contradicted',
  voice_matcher: 'Voice matcher',
  face_matcher: 'Face matcher',
  cross_case_matcher: 'Cross-case matcher',
  synthetic_examiner: 'Synthetic examiner',
  rerecord_presence: 'Re-record',
  rerecord_anchor: 'Re-record ID anchor',
  live_call: 'Live call',
  in_person: 'In person',
  ocr_verhoeff: 'Auto-masked',
}

/** Turns machine labels like `CHALLENGE_SENT` or `doubt_resolved_kintsugi` into plain words. */
export function humanize(value: string | null | undefined): string {
  if (!value) return ''
  if (KNOWN[value]) return KNOWN[value]
  if (!/[_]/.test(value) && !/^[A-Z]+$/.test(value)) return value
  const words = value.replace(/[_-]+/g, ' ').trim().toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}
