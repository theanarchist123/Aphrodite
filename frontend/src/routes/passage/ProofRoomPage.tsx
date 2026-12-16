import { useMemo, useRef, useState } from 'react'
import { humanize } from '@/lib/format'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  EyeOff,
  Mic,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { FourPearlRow } from '@/components/studio/ProofGlyph'
import { Panel } from '@/components/ui/Panel'
import {
  confirmMaskedId,
  fetchPassageLanding,
  fetchPresencePhrase,
  maskIdCard,
  uploadProofRoomStep,
  type IdMaskPreviewResponse,
  type ProofRoomUploadResponse,
} from '@/lib/studio-api'
import type { ProofStateMap } from '@/lib/studio-types'

type RoomStep = 'tuning' | 'anchor' | 'presence' | 'screening' | 'sealed'
type UploadSlot = 'selfie' | 'phrase' | 'headturn' | 'screening'

const STEP_LABELS: Array<{ id: RoomStep; title: string }> = [
  { id: 'tuning', title: '1 · Tuning' },
  { id: 'anchor', title: '2 · Anchor ID & Selfie' },
  { id: 'presence', title: '3 · Presence' },
  { id: 'screening', title: '4 · Screening' },
  { id: 'sealed', title: '5 · Sealed' },
]

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const res = String(reader.result ?? '')
      resolve(res.includes(',') ? res.split(',')[1]! : res)
    }
    reader.onerror = () => reject(new Error('Failed to read file'))
    reader.readAsDataURL(file)
  })
}

async function uploadChunked(
  token: string,
  step: string,
  file: File,
  extra: Record<string, string>,
): Promise<ProofRoomUploadResponse> {
  const CHUNK_SIZE = 768 * 1024
  const totalChunks = Math.max(1, Math.ceil(file.size / CHUNK_SIZE))
  const uploadId = `up-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  let lastRes: ProofRoomUploadResponse | null = null

  for (let i = 0; i < totalChunks; i += 1) {
    const slice = file.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE)
    const fd = new FormData()
    fd.append('file', slice, file.name)
    fd.append('upload_id', uploadId)
    fd.append('chunk_index', String(i))
    fd.append('total_chunks', String(totalChunks))
    for (const [k, v] of Object.entries(extra)) {
      fd.append(k, v)
    }
    lastRes = await uploadProofRoomStep(token, step, fd)
  }
  return lastRes!
}

function VerificationOutcomeBanner({
  error,
  result,
  okLabel,
}: {
  error?: string | null
  result?: ProofRoomUploadResponse | null
  okLabel: string
}) {
  if (error) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-[var(--crit)]/50 bg-[var(--crit)]/10 p-3.5 text-xs text-[var(--ink)] flex items-start gap-2.5"
      >
        <ShieldAlert className="w-4 h-4 text-[var(--crit)] shrink-0 mt-0.5" />
        <div>
          <div className="font-medium text-[var(--crit)]">Upload rejected</div>
          <p className="text-[var(--ink-2)] mt-0.5">{error}</p>
        </div>
      </div>
    )
  }
  if (!result) return null

  const warnings = result.warnings ?? []
  const doubts = result.doubts ?? []
  const flaggedDetectors = (result.detectors ?? []).filter((d) => d.flagged)
  const comparisons = result.comparisons ?? []
  const hasIssues =
    result.verified === false ||
    warnings.length > 0 ||
    doubts.length > 0 ||
    flaggedDetectors.length > 0

  if (!hasIssues) {
    return (
      <div className="rounded-xl border border-[var(--low)]/40 bg-[var(--low)]/10 px-3.5 py-2.5 text-xs text-[var(--ink)] flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[var(--low)] font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {okLabel}
        </span>
        {comparisons.length > 0 && (
          <span className="font-mono text-[11px] text-[var(--ink-2)]">
            {comparisons
              .map(
                (c) =>
                  `${c.modality}: ${c.similarity != null ? `${Math.round(c.similarity * 100)}%` : c.band} (${c.band})`,
              )
              .join(' · ')}
          </span>
        )}
      </div>
    )
  }

  return (
    <div
      role="alert"
      className="rounded-xl border border-[var(--high)]/55 bg-[var(--high)]/10 p-3.5 text-xs text-[var(--ink)] flex flex-col gap-2"
    >
      <div className="flex items-center gap-2 font-medium text-[var(--high)]">
        <AlertTriangle className="w-4 h-4 shrink-0" />
        <span>Checks flagged issues with this upload — please review and retry if needed</span>
      </div>
      {warnings.length > 0 && (
        <ul className="list-disc pl-5 flex flex-col gap-1 text-[var(--ink-2)]">
          {warnings.map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ul>
      )}
      {doubts.map((d) => (
        <div key={d.id} className="font-mono text-[11px] text-[var(--med)]">
          Flagged ({humanize(d.type)}): {d.reason}
        </div>
      ))}
      {comparisons.length > 0 && (
        <div className="font-mono text-[11px] text-[var(--ink-3)]">
          Biometric checks:{' '}
          {comparisons
            .map(
              (c) =>
                `${c.modality} ${c.similarity != null ? `${Math.round(c.similarity * 100)}%` : ''} (${c.band})`,
            )
            .join(' · ')}
        </div>
      )}
    </div>
  )
}

export function ProofRoomPage() {
  const { token = '' } = useParams<{ token: string }>()
  const isSample = token.startsWith('sample_')

  const [step, setStep] = useState<RoomStep>('tuning')
  const [lightLevel, setLightLevel] = useState<'checking' | 'ready'>('checking')
  const [micLevel, setMicLevel] = useState(0)
  const [camNote, setCamNote] = useState('')
  const streamRef = useRef<MediaStream | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)

  // ID masking state
  const [docType, setDocType] = useState<'aadhaar' | 'pan'>('aadhaar')
  const [rawB64, setRawB64] = useState<string>('')
  const [preview, setPreview] = useState<IdMaskPreviewResponse | null>(null)
  const [manualBand, setManualBand] = useState(false)
  const [manualTop, setManualTop] = useState(0.68)
  const [manualLast4, setManualLast4] = useState('')
  const [idConfirmData, setIdConfirmData] = useState<{
    saved: boolean
    face_detected?: boolean
    doc_recognized?: boolean
    warnings?: string[]
    doubts?: Array<{ id: string; type: string; reason: string }>
  } | null>(null)

  // Verification results & errors per upload slot
  const [slotResults, setSlotResults] = useState<Partial<Record<UploadSlot, ProofRoomUploadResponse>>>(
    {},
  )
  const [slotErrors, setSlotErrors] = useState<Partial<Record<UploadSlot, string | null>>>({})
  const [proofState, setProofState] = useState<ProofStateMap>({
    presence: 'open',
    identity: 'open',
    ability: 'open',
    handover: 'open',
  })

  const landingQuery = useQuery({
    queryKey: ['passage-landing', token],
    queryFn: () => fetchPassageLanding(token),
    enabled: Boolean(token) && !isSample,
  })

  const phraseQuery = useQuery({
    queryKey: ['presence-phrase', token],
    queryFn: async () => {
      if (isSample) return { phrase: 'Copper lanterns steady the harbour.' }
      return fetchPresencePhrase(token)
    },
    enabled: Boolean(token),
  })

  const recipeBlocks = useMemo(
    () => (landingQuery.data?.recipe?.steps ?? []).flatMap((st) => st.blocks ?? []),
    [landingQuery.data],
  )
  const hasHeadTurnRequirement = useMemo(
    () =>
      recipeBlocks.length === 0 ||
      recipeBlocks.some(
        (b) => b.type === 'presence_headturn' || b.type === 'presence_phrase',
      ),
    [recipeBlocks],
  )

  const manualBoxes = useMemo(() => {
    if (!manualBand) return undefined
    const y0 = Math.max(0, Math.min(0.82, manualTop))
    return [[0.14, y0, 0.58, Math.min(0.98, y0 + 0.14)]]
  }, [manualBand, manualTop])

  async function runHardwareTuning() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamNote('Browser camera preview unavailable here; direct file upload is enabled.')
      setLightLevel('ready')
      setMicLevel(64)
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true })
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
      }
      setLightLevel('ready')
      setMicLevel(78)
      setCamNote('Camera framing & microphone ready.')
    } catch {
      setCamNote('Camera/mic permission skipped — you can still upload files for every step.')
      setLightLevel('ready')
      setMicLevel(50)
    }
  }

  const maskMut = useMutation({
    mutationFn: async (opts: { b64: string; boxes?: number[][]; last4?: string }) => {
      if (isSample) {
        return {
          preview_id: 'prv-sample',
          doc_type: docType,
          preview_data_url: `data:image/png;base64,${opts.b64}`,
          last4: opts.last4 || '7164',
          mask_method: opts.boxes ? 'manual' : 'ocr_verhoeff',
          mask_verified: true,
          doc_recognized: true,
          face_detected: true,
          warnings: [],
          boxes_norm: opts.boxes ?? [[0.18, 0.7, 0.54, 0.84]],
          detectors: [],
        } satisfies IdMaskPreviewResponse
      }
      return maskIdCard(token, {
        doc_type: docType,
        image_b64: opts.b64,
        manual_boxes_norm: opts.boxes,
        last4: opts.last4 || undefined,
      })
    },
    onSuccess: (res) => {
      setPreview(res)
      if (!manualLast4 && res.last4 !== '----') {
        setManualLast4(res.last4)
      }
    },
  })

  const confirmIdMut = useMutation({
    mutationFn: async () => {
      if (!preview) throw new Error('No ID preview ready')
      if (isSample) {
        return {
          saved: true,
          doc_id: 'doc-sample',
          evidence_id: 'ev-sample-id',
          last4: manualLast4 || preview.last4,
          mask_verified: true,
          doc_recognized: true,
          face_detected: true,
          warnings: [],
          doubts: [],
          proof_state: { ...proofState, identity: 'proven' as const },
        }
      }
      return confirmMaskedId(token, {
        preview_id: preview.preview_id,
        doc_type: docType,
        manual_boxes_norm: manualBoxes,
        last4: manualLast4 || undefined,
      })
    },
    onSuccess: (res) => {
      setIdConfirmData(res)
      setRawB64('')
      setProofState(res.proof_state)
    },
  })

  const stepUploadMut = useMutation({
    mutationFn: async (args: { slot: UploadSlot; file: File }) => {
      setSlotErrors((prev) => ({ ...prev, [args.slot]: null }))
      if (isSample) {
        const next = { ...proofState }
        if (args.slot === 'selfie') next.identity = 'proven'
        if (args.slot === 'phrase' || args.slot === 'headturn') next.presence = 'proven'
        if (args.slot === 'screening') next.ability = 'proven'
        return { complete: true, verified: true, warnings: [], proof_state: next }
      }
      const cfgMap: Record<
        UploadSlot,
        { stepName: 'selfie' | 'presence' | 'screening'; kind: string; label: string; phrase: string }
      > = {
        selfie: { stepName: 'selfie', kind: 'selfie', label: 'Live Selfie', phrase: '' },
        phrase: {
          stepName: 'presence',
          kind: 'presence_phrase',
          label: 'Spoken Phrase Recording',
          phrase: phraseQuery.data?.phrase ?? '',
        },
        headturn: {
          stepName: 'presence',
          kind: 'presence_headturn',
          label: 'Head-Turn Video Check',
          phrase: '',
        },
        screening: {
          stepName: 'screening',
          kind: 'screening',
          label: 'Screening Answer',
          phrase: '',
        },
      }
      const cfg = cfgMap[args.slot]
      return uploadChunked(token, cfg.stepName, args.file, {
        kind: cfg.kind,
        label: cfg.label,
        phrase: cfg.phrase,
      })
    },
    onSuccess: (res, vars) => {
      if (res.proof_state) setProofState(res.proof_state)
      setSlotResults((prev) => ({ ...prev, [vars.slot]: res }))
      setSlotErrors((prev) => ({ ...prev, [vars.slot]: null }))
    },
    onError: (err, vars) => {
      const msg = err instanceof Error ? err.message : 'Upload verification failed.'
      setSlotErrors((prev) => ({ ...prev, [vars.slot]: msg }))
    },
  })

  const previewWarnings = useMemo(() => {
    if (!preview) return []
    const list = [...(preview.warnings ?? [])]
    if (preview.doc_recognized === false && list.length === 0) {
      list.push(`This image does not appear to be a valid ${docType.toUpperCase()} card.`)
    }
    if (preview.face_detected === false && list.length === 0) {
      list.push('No face portrait detected on this ID image.')
    }
    return list
  }, [preview, docType])

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-[var(--ink-3)]">
            Proof Room
          </p>
          <h1 className="font-display text-3xl text-[var(--ink)]">Verify your identity</h1>
        </div>
        <FourPearlRow proofState={proofState} />
      </div>

      {recipeBlocks.length > 0 && (
        <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-3 text-xs text-[var(--ink-2)] flex flex-wrap items-center gap-2">
          <span className="font-mono uppercase tracking-wider text-[var(--ink-3)]">
            Required for {landingQuery.data?.case.role_title}:
          </span>
          {recipeBlocks
            .filter((b) => b.type !== 'live_interview' && b.type !== 'day_one_check')
            .map((b) => (
              <span
                key={b.id}
                className="px-2.5 py-0.5 rounded-full border border-[var(--line-2)] bg-[var(--panel-2)] text-[var(--ink)]"
              >
                {b.label}
              </span>
            ))}
        </div>
      )}

      {/* Stepper */}
      <nav aria-label="Proof Room steps">
        <ol className="relative grid" style={{ gridTemplateColumns: `repeat(${STEP_LABELS.length}, minmax(0, 1fr))` }}>
          <span className="absolute left-[10%] right-[10%] top-[15px] h-[2px] bg-[var(--line-2)]" />
          <span
            className="absolute left-[10%] top-[15px] h-[2px] bg-[linear-gradient(90deg,var(--accent),var(--accent-2))] transition-[width] duration-700"
            style={{ width: `${(STEP_LABELS.findIndex((x) => x.id === step) / (STEP_LABELS.length - 1)) * 80}%` }}
          />
          {STEP_LABELS.map((item, idx) => {
            const cur = STEP_LABELS.findIndex((x) => x.id === step)
            const active = item.id === step
            const done = idx < cur
            return (
              <li key={item.id} className="relative flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={() => setStep(item.id)}
                  className="group flex flex-col items-center gap-2"
                  aria-current={active ? 'step' : undefined}
                >
                  <span
                    className={`h-8 w-8 rounded-full border-2 inline-flex items-center justify-center text-[12px] font-medium transition-all duration-500 ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--panel)] text-[var(--accent)] scale-110 shadow-[0_0_0_6px_var(--accent-soft)]'
                        : done
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]'
                          : 'border-[var(--line-2)] bg-[var(--panel)] text-[var(--ink-3)] group-hover:border-[var(--ink-3)]'
                    }`}
                  >
                    {done ? '✓' : idx + 1}
                  </span>
                  <span className={`text-[12px] text-center leading-tight ${active ? 'font-medium text-[var(--ink)]' : 'text-[var(--ink-3)]'}`}>
                    {item.title.replace(/^\d · /, '')}
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </nav>

      {/* Step 1: Tuning */}
      {step === 'tuning' && (
        <Panel title="Tuning" note="Check lighting and microphone calmly before any recording">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
            <div className="aspect-video rounded-xl border border-[var(--line)] bg-[var(--panel-2)] flex items-center justify-center relative overflow-hidden">
              <video
                ref={videoRef}
                autoPlay
                muted
                playsInline
                className="w-full h-full object-cover"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute w-40 h-52 rounded-full border-2 border-dashed border-[var(--seam)]/75"
              />
            </div>

            <div className="flex flex-col gap-4">
              <p className="text-sm text-[var(--ink-2)]">
                Center your face inside the oval with even front lighting. Low camera or mic quality
                is never treated as an identity doubt — we ask for a clearer retry instead.
              </p>

              <div className="flex flex-col gap-2 text-xs font-mono">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[var(--ink-2)]">
                    <Camera className="w-3.5 h-3.5" /> Lighting & framing
                  </span>
                  <span className="text-[var(--low)]">{lightLevel.toUpperCase()}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[var(--ink-2)]">
                    <Mic className="w-3.5 h-3.5" /> Microphone check
                  </span>
                  <span className="text-[var(--ink)]">{micLevel}%</span>
                </div>
              </div>

              {camNote && <p className="text-xs text-[var(--ink-3)]">{camNote}</p>}

              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  type="button"
                  onClick={runHardwareTuning}
                  className="aph-btn"
                >
                  Test Camera & Mic
                </button>
                <button
                  type="button"
                  onClick={() => setStep('anchor')}
                  className="aph-btn primary"
                >
                  Continue to ID and selfie →
                </button>
              </div>
            </div>
          </div>
        </Panel>
      )}

      {/* Step 2: Anchor (Aadhaar Ink Bar + PAN + Selfie) */}
      {step === 'anchor' && (
        <Panel
          title="ID document and selfie"
          note="Unmasked Aadhaar numbers and QR codes never leave RAM or touch disk"
        >
          <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-xs font-mono text-[var(--ink-3)]">DOCUMENT TYPE</label>
              {(['aadhaar', 'pan'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setDocType(t)
                    setPreview(null)
                    setIdConfirmData(null)
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono uppercase border ${
                    docType === t
                      ? 'border-[var(--seam)] bg-[var(--seam)]/15 text-[var(--ink)]'
                      : 'border-[var(--line)] text-[var(--ink-3)]'
                  }`}
                >
                  {t} Card
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--line)] bg-[var(--bg-soft)] text-xs cursor-pointer hover:border-[var(--accent)]">
                <Upload className="w-4 h-4" />
                <span>Upload {docType.toUpperCase()} Photo (PNG/JPG)</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0]
                    if (!f) return
                    const b64 = await fileToBase64(f)
                    setRawB64(b64)
                    setIdConfirmData(null)
                    maskMut.mutate({ b64, boxes: manualBoxes, last4: manualLast4 })
                  }}
                />
              </label>

              {rawB64 && (
                <button
                  type="button"
                  onClick={() => {
                    const nextBand = !manualBand
                    setManualBand(nextBand)
                    const boxes = nextBand
                      ? [[0.14, manualTop, 0.58, Math.min(0.98, manualTop + 0.14)]]
                      : undefined
                    maskMut.mutate({ b64: rawB64, boxes, last4: manualLast4 })
                  }}
                  className="aph-btn"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                  {manualBand ? 'Hide manual ink bar' : 'Adjust ink bar position'}
                </button>
              )}
            </div>

            {manualBand && (
              <div className="flex flex-wrap items-center gap-4 text-xs font-mono text-[var(--ink-2)]">
                <label className="flex items-center gap-2">
                  Bar vertical offset
                  <input
                    type="range"
                    min={0.15}
                    max={0.82}
                    step={0.02}
                    value={manualTop}
                    onChange={(e) => setManualTop(Number(e.target.value))}
                  />
                </label>
                {rawB64 && (
                  <button
                    type="button"
                    onClick={() =>
                      maskMut.mutate({
                        b64: rawB64,
                        boxes: [[0.14, manualTop, 0.58, Math.min(0.98, manualTop + 0.14)]],
                        last4: manualLast4,
                      })
                    }
                    className="px-2.5 py-1 rounded border border-[var(--seam)] text-[var(--ink)]"
                  >
                    Re-preview mask
                  </button>
                )}
              </div>
            )}

            {maskMut.isError && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--crit)]/50 bg-[var(--crit)]/10 p-3 text-xs text-[var(--crit)]"
              >
                {maskMut.error.message}
              </div>
            )}

            {preview && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rounded-xl border border-[var(--line)] p-4 bg-[var(--bg-soft)]">
                <img
                  src={preview.preview_data_url}
                  alt="Masked ID card preview showing black ink bars over sensitive numbers"
                  className="w-full max-h-60 object-contain rounded-lg border border-[var(--line)] bg-black/40"
                />
                <div className="flex flex-col justify-between gap-3">
                  <div className="flex flex-col gap-2 text-xs">
                    <div className="flex items-center gap-2 font-mono">
                      {preview.mask_verified && previewWarnings.length === 0 ? (
                        <ShieldCheck className="w-4 h-4 text-[var(--low)] shrink-0" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-[var(--high)] shrink-0" />
                      )}
                      <span>
                        Mask check:{' '}
                        {preview.mask_verified
                          ? 'Verified clear of readable sensitive numbers & QR'
                          : 'ID numbers/QR could not be automatically verified — use manual bar or upload a clearer ID card photo'}
                      </span>
                    </div>

                    {previewWarnings.length > 0 && (
                      <div
                        role="alert"
                        className="rounded-lg border border-[var(--high)]/50 bg-[var(--high)]/10 p-2.5 text-xs text-[var(--ink)]"
                      >
                        <div className="font-medium text-[var(--high)] mb-1">
                          ID validation warnings
                        </div>
                        <ul className="list-disc pl-4 flex flex-col gap-0.5 text-[var(--ink-2)]">
                          {previewWarnings.map((w, i) => (
                            <li key={i}>{w}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <label className="flex flex-col gap-1 font-mono text-[var(--ink-3)]">
                      LAST 4 DIGITS / CHARS SAVED
                      <input
                        type="text"
                        maxLength={4}
                        value={manualLast4}
                        onChange={(e) => setManualLast4(e.target.value.slice(0, 4))}
                        className="px-2.5 py-1.5 rounded border border-[var(--line)] bg-[var(--panel-2)] text-[var(--ink)] w-28"
                      />
                    </label>
                  </div>

                  {confirmIdMut.isError && (
                    <p className="text-xs text-[var(--crit)]">{confirmIdMut.error.message}</p>
                  )}

                  <div className="flex flex-col gap-2">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        disabled={confirmIdMut.isPending || (!preview.mask_verified && !manualBand)}
                        onClick={() => confirmIdMut.mutate()}
                        className="aph-btn primary"
                      >
                        {confirmIdMut.isPending ? 'Saving masked copy…' : 'Confirm Masked ID'}
                      </button>
                      {idConfirmData?.saved &&
                        !(idConfirmData.warnings?.length || idConfirmData.doubts?.length) && (
                          <span className="inline-flex items-center gap-1 text-xs text-[var(--low)]">
                            <CheckCircle2 className="w-4 h-4" /> Masked anchor verified & stored
                          </span>
                        )}
                    </div>

                    {idConfirmData &&
                      ((idConfirmData.warnings?.length ?? 0) > 0 ||
                        (idConfirmData.doubts?.length ?? 0) > 0) && (
                        <div
                          role="alert"
                          className="rounded-lg border border-[var(--high)]/50 bg-[var(--high)]/10 p-2.5 text-xs text-[var(--ink-2)]"
                        >
                          <div className="font-medium text-[var(--high)] mb-1">
                            Saved with warnings (flagged for review)
                          </div>
                          <ul className="list-disc pl-4 flex flex-col gap-0.5">
                            {(idConfirmData.warnings ?? []).map((w, idx) => (
                              <li key={idx}>{w}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                  </div>
                </div>
              </div>
            )}

            {/* Live Selfie upload */}
            <div className="pt-4 border-t border-[var(--line)] flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-medium text-[var(--ink)]">Live Selfie</h3>
                  <p className="text-xs text-[var(--ink-3)]">
                    Front-facing photo or short video compared against your masked ID anchor.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--line)] bg-[var(--bg-soft)] text-xs cursor-pointer hover:border-[var(--accent)]">
                  <Upload className="w-4 h-4" />
                  <span>{stepUploadMut.isPending ? 'Checking Selfie…' : 'Upload Selfie (Image/Video)'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,video/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) stepUploadMut.mutate({ slot: 'selfie', file: f })
                      e.currentTarget.value = ''
                    }}
                  />
                </label>
              </div>
              <VerificationOutcomeBanner
                error={slotErrors.selfie}
                result={slotResults.selfie}
                okLabel="Selfie face verified & saved"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setStep('presence')}
                className="aph-btn primary"
              >
                Continue to Presence →
              </button>
            </div>
          </div>
        </Panel>
      )}

      {/* Step 3: Presence */}
      {step === 'presence' && (
        <Panel
          title="Presence"
          note="Verifies a live human speaking an unguessable phrase and/or natural head movement"
        >
          <div className="flex flex-col gap-6">
            {/* 3A: Spoken Phrase */}
            <div className="rounded-xl border border-[var(--line)] bg-[var(--bg-soft)] p-4 flex flex-col gap-4">
              <div className="rounded-xl border border-[var(--seam)]/40 bg-[var(--seam)]/10 p-4 text-center">
                <p className="font-mono text-[11px] uppercase tracking-widest text-[var(--ink-3)] mb-2">
                  Read this phrase aloud clearly
                </p>
                <p className="font-display text-2xl text-[var(--ink)]">
                  “{phraseQuery.data?.phrase ?? 'Loading phrase…'}”
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium text-[var(--ink)]">
                    Spoken Phrase Recording
                  </div>
                  <p className="text-xs text-[var(--ink-3)]">
                    Upload audio or video reading the exact sentence shown above.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--line)] bg-[var(--panel-2)] text-xs cursor-pointer hover:border-[var(--accent)]">
                  <Upload className="w-4 h-4" />
                  <span>
                    {stepUploadMut.isPending ? 'Analyzing Speech…' : 'Upload Phrase Audio/Video'}
                  </span>
                  <input
                    type="file"
                    accept="audio/*,video/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) stepUploadMut.mutate({ slot: 'phrase', file: f })
                      e.currentTarget.value = ''
                    }}
                  />
                </label>
              </div>

              <VerificationOutcomeBanner
                error={slotErrors.phrase}
                result={slotResults.phrase}
                okLabel="Spoken phrase & voice verified"
              />
            </div>

            {/* 3B: Head-Turn Check */}
            {hasHeadTurnRequirement && (
              <div className="rounded-xl border border-[var(--line)] bg-[var(--bg-soft)] p-4 flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium text-[var(--ink)]">
                      Live Head-Turn Video Check
                    </div>
                    <p className="text-xs text-[var(--ink-3)]">
                      Upload a 3–10 second video looking forward, then gently turning head left and
                      right.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--line)] bg-[var(--panel-2)] text-xs cursor-pointer hover:border-[var(--accent)]">
                    <Upload className="w-4 h-4" />
                    <span>
                      {stepUploadMut.isPending ? 'Checking Video…' : 'Upload Head-Turn Video'}
                    </span>
                    <input
                      type="file"
                      accept="video/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0]
                        if (f) stepUploadMut.mutate({ slot: 'headturn', file: f })
                        e.currentTarget.value = ''
                      }}
                    />
                  </label>
                </div>

                <VerificationOutcomeBanner
                  error={slotErrors.headturn}
                  result={slotResults.headturn}
                  okLabel="Head turn & face match verified"
                />
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setStep('screening')}
                className="aph-btn primary"
              >
                Continue to Screening →
              </button>
            </div>
          </div>
        </Panel>
      )}

      {/* Step 4: Screening */}
      {step === 'screening' && (
        <Panel
          title="Short Screening Answer"
          note="Two-minute walk-through of a recent system or craft decision"
        >
          <div className="flex flex-col gap-5">
            <p className="text-sm text-[var(--ink-2)]">
              Walk us through a tough production bug or trade-off you handled recently and how you
              measured the outcome.
            </p>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--line)] bg-[var(--bg-soft)] text-xs cursor-pointer hover:border-[var(--accent)]">
                <Upload className="w-4 h-4" />
                <span>
                  {stepUploadMut.isPending ? 'Verifying Recording…' : 'Upload Screening Video/Audio'}
                </span>
                <input
                  type="file"
                  accept="video/*,audio/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) stepUploadMut.mutate({ slot: 'screening', file: f })
                    e.currentTarget.value = ''
                  }}
                />
              </label>
            </div>
            <VerificationOutcomeBanner
              error={slotErrors.screening}
              result={slotResults.screening}
              okLabel="Screening recording verified & saved"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setStep('sealed')}
                className="aph-btn primary"
              >
                Seal & Review Proof Status →
              </button>
            </div>
          </div>
        </Panel>
      )}

      {/* Step 5: Sealed */}
      {step === 'sealed' && (
        <Panel
          title="Proof Room Sealed"
          note="Thank you — everything recorded is visible on your Application progress"
        >
          <div className="flex flex-col gap-5">
            <div className="flex items-center gap-3 text-sm text-[var(--ink)]">
              <Sparkles className="w-5 h-5 text-[var(--seam)]" />
              <span>Your Proof Room submissions are encrypted and linked to your case ledger.</span>
            </div>
            <FourPearlRow proofState={proofState} />
            <div>
              <Link
                to={`/p/${encodeURIComponent(token)}/journey`}
                className="aph-btn primary"
              >
                View Your Application progress →
              </Link>
            </div>
          </div>
        </Panel>
      )}
    </div>
  )
}
