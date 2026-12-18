import { useEffect, useMemo, useRef, useState } from 'react'
import { humanize } from '@/lib/format'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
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
  fetchPassageJourney,
  updateRoom,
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
  if (!lastRes?.complete || !lastRes.evidence_id) {
    throw new Error('The server did not confirm the upload. Please retry.')
  }
  return lastRes
}

function VerificationOutcomeBanner({
  error,
  result,
  okLabel,
  restored,
}: {
  restored?: boolean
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
          <div className="font-medium text-[var(--crit)]">Upload not confirmed</div>
          <p className="text-[var(--ink-2)] mt-0.5">{error}</p>
        </div>
      </div>
    )
  }
  if (!result) return restored ? <p className="text-sm">Previously saved for review.</p> : null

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
        <span>Upload saved for review. Check the details below.</span>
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

  return <ProofRoom key={token} token={token} isSample={isSample} />
}

function ProofRoom({ token, isSample }: { token: string; isSample: boolean }) {
  const qc = useQueryClient()
  const [selected, setStep] = useState<RoomStep | null>(null)
  const [started, setStarted] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [reading, setReading] = useState(false)
  const [readError, setReadError] = useState('')
  const [testing, setTesting] = useState(false)
  const [lightLevel, setLightLevel] = useState('Not tested')
  const [micStatus, setMicStatus] = useState('Not tested')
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

  const journey = useQuery({
    queryKey: ['passage-journey', token],
    queryFn: () => fetchPassageJourney(token),
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    staleTime: 0,
    enabled: Boolean(token) && !isSample,
  })

  const phraseQuery = useQuery({
    queryKey: ['presence-phrase', token],
    queryFn: async () => {
      if (isSample) return { phrase: 'Copper lanterns steady the harbour.' }
      return fetchPresencePhrase(token)
    },
    enabled: isSample || Boolean(journey.data?.room?.required.includes('presence_phrase') && !journey.data.room.submitted),
    staleTime: Infinity,
  })

  const recipeBlocks = useMemo(
    () => (journey.data?.recipe?.steps ?? []).flatMap((st) => st.blocks ?? []),
    [journey.data],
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
      setLightLevel('Unavailable')
      setMicStatus('Unavailable')
      return
    }
    setTesting(true)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true })
      if (!videoRef.current) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
      }
      setLightLevel(stream.getVideoTracks().length ? 'Connected' : 'Unavailable')
      setMicStatus(stream.getAudioTracks().length ? 'Connected' : 'Unavailable')
      setCamNote('Check the preview and confirm that your camera and microphone are connected.')
    } catch {
      setCamNote('Camera/mic permission skipped — you can still upload files for every step.')
      setLightLevel('Skipped')
      setMicStatus('Skipped')
    } finally {
      setTesting(false)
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
      setStep('anchor')
      setIdConfirmData(res)
      setRawB64('')
      maskMut.reset()
      setProofState(res.proof_state)
      invalidate()
    },
  })

  const stepUploadMut = useMutation({
    mutationFn: async (args: { slot: UploadSlot; file: File }) => {
      setStep(step)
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
      invalidate()
      setSlotResults((prev) => ({ ...prev, [vars.slot]: res }))
      setSlotErrors((prev) => ({ ...prev, [vars.slot]: null }))
    },
    onError: (err, vars) => {
      const msg = err instanceof Error ? err.message : 'Upload verification failed.'
      setSlotErrors((prev) => ({ ...prev, [vars.slot]: msg }))
      if (!isSample) void journey.refetch()
    },
  })

  function invalidate() {
    void qc.invalidateQueries({ queryKey: ['passage-journey', token], refetchType: 'none' })
  }

  const advance = useMutation({
    mutationFn: async (action: 'start' | 'submit') => {
      if (!isSample) {
        const progress = await updateRoom(token, action)
        if (action === 'submit' && !progress.submitted) throw new Error('Submission was not confirmed.')
      }
      return action
    },
    onError: () => { void journey.refetch() },
    onSuccess: (action) => {
      if (action === 'start') setStarted(true)
      else {
        setSubmitted(true)
        qc.setQueryData<Awaited<ReturnType<typeof fetchPassageJourney>>>(['passage-journey', token], (previous) =>
          previous?.room ? { ...previous, room: { ...previous.room, submitted: true } } : previous)
      }
      setStep(action === 'start' ? steps[1]!.id : null)
      invalidate()
      void qc.invalidateQueries({ queryKey: ['passage-landing', token] })
    },
  })
  const room = journey.data?.room
  const steps = STEP_LABELS.filter(({ id }) => {
    if (!room || id === 'tuning' || id === 'sealed') return true
    return room.required.includes({ anchor: 'identity_anchor', presence: 'presence_phrase', screening: 'screening' }[id])
  })
  const busy = testing || reading || maskMut.isPending || confirmIdMut.isPending ||
    stepUploadMut.isPending || advance.isPending
  const saved = (kind: string) => Boolean(room?.saved.includes(kind))
  const done = (slot: UploadSlot, kind: string) =>
    !slotErrors[slot] && (slotResults[slot]?.complete || saved(kind))
  const idSaved = idConfirmData?.saved || (!rawB64 && saved('identity_anchor'))
  const complete: Record<RoomStep, boolean> = {
    tuning: Boolean(started || room?.started),
    anchor: Boolean(idSaved && done('selfie', 'selfie')),
    presence: Boolean(done('phrase', 'presence_phrase') && done('headturn', 'presence_headturn')),
    screening: Boolean(done('screening', 'screening')),
    sealed: Boolean(submitted || room?.submitted),
  }
  const last = steps[steps.length - 2]!.id
  const firstMissing = steps.find(({ id }) => !complete[id])?.id
  const resume = firstMissing && firstMissing !== 'sealed' ? firstMissing : last
  const step = complete.sealed ? 'sealed' : selected ?? resume
  const next = steps[steps.findIndex((item) => item.id === step) + 1]
  const continueLabel = next?.id === 'sealed' ? 'Submit for review' :
    next?.id === 'anchor' ? 'Continue to ID and selfie →' :
    next?.id === 'presence' ? 'Continue to Presence →' : 'Continue to Screening →'
  function goNext() {
    if (busy || !next) return
    if (step === 'tuning' && !complete.tuning && last !== 'tuning') advance.mutate('start')
    else if (next.id === 'sealed') advance.mutate('submit')
    else setStep(next.id)
  }
  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
  }, [step])
  const activeSlot = stepUploadMut.isPending ? stepUploadMut.variables.slot : null
  const message = activeSlot ? 'Uploading and checking your file. Please keep this page open.' :
    advance.isPending ? 'Saving progress…' : testing ? 'Waiting for camera and microphone…' : 'Processing your ID…'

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

  if (!isSample && !journey.data) {
    if (journey.isLoading) return <p role="status">Restoring your saved uploads…</p>
    return <Panel title="Could not load your progress">
      <p role="alert">{journey.error?.message ?? 'Connection interrupted.'}</p>
      <button className="aph-btn" onClick={() => void journey.refetch()}>Try again</button>
    </Panel>
  }
  const state = idConfirmData || Object.keys(slotResults).length ? proofState : journey.data?.case.proof_state ?? proofState
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-[var(--ink-3)]">
            Proof Room
          </p>
          <h1 className="font-display text-3xl text-[var(--ink)]">Verify your identity</h1>
        </div>
        <FourPearlRow proofState={state} />
      </div>

      {recipeBlocks.length > 0 && (
        <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-3 text-xs text-[var(--ink-2)] flex flex-wrap items-center gap-2">
          <span className="font-mono uppercase tracking-wider text-[var(--ink-3)]">
            Required for {journey.data?.case.role_title}:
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

      {!busy && step !== 'sealed' && step !== 'tuning' && !complete[step] && (
        <p className="text-sm text-[var(--ink-2)]">
          {step === 'anchor' ? 'Confirm the masked ID and upload a selfie to continue.' :
            step === 'presence' ? 'Save both the spoken phrase and head-turn recording to continue.' :
            'Upload your screening answer before submitting.'}
        </p>
      )}
      {busy && <p role="status" className="text-sm">{message}</p>}
      {advance.isError && <p role="alert">{advance.error.message}</p>}
      {readError && <p role="alert">{readError}</p>}
      <fieldset disabled={busy} aria-busy={busy} className="flex min-w-0 flex-col gap-6 border-0 p-0 disabled:opacity-70">
      {/* Stepper */}
      <nav aria-label="Proof Room steps">
        <ol className="relative grid" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
          <span className="absolute left-[10%] right-[10%] top-[15px] h-[2px] bg-[var(--line-2)]" />
          <span
            className="absolute left-[10%] top-[15px] h-[2px] bg-[linear-gradient(90deg,var(--accent),var(--accent-2))] transition-[width] duration-700"
            style={{ width: `${(steps.findIndex((x) => x.id === step) / (steps.length - 1)) * 80}%` }}
          />
          {steps.map((item, idx) => {
            const cur = steps.findIndex((x) => x.id === step)
            const active = item.id === step
            const done = idx < cur
            return (
              <li key={item.id} className="relative flex flex-col items-center gap-2">
                <button
                  type="button"
                  disabled={complete.sealed || item.id === 'sealed' || idx > steps.findIndex((x) => x.id === resume)}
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
                    <Camera className="w-3.5 h-3.5" /> Camera preview
                  </span>
                  <span className="text-[var(--low)]">{lightLevel.toUpperCase()}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[var(--ink-2)]">
                    <Mic className="w-3.5 h-3.5" /> Microphone check
                  </span>
                  <span className="text-[var(--ink)]">{micStatus}</span>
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
                  onClick={goNext} disabled={busy}
                  className="aph-btn primary"
                >
                  {continueLabel}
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
                    e.currentTarget.value = ''
                    setReading(true)
                    setReadError('')
                    setPreview(null)
                    setIdConfirmData(null)
                    setManualLast4('')
                    try {
                      const b64 = await fileToBase64(f)
                      setRawB64(b64)
                      maskMut.mutate({ b64, boxes: manualBoxes })
                    } catch {
                      setReadError('Could not read that ID photo. Choose the file again.')
                    } finally {
                      setReading(false)
                    }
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
                        disabled={idConfirmData?.saved || confirmIdMut.isPending || (!preview.mask_verified && !manualBand)}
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

            {saved('identity_anchor') && !preview && <p>Masked ID previously saved.</p>}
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
                  <span>{activeSlot === 'selfie' ? 'Checking Selfie…' : 'Upload Selfie (Image/Video)'}</span>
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
                  restored={saved('selfie')}
                okLabel="Selfie face verified & saved"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={goNext} disabled={busy || !complete[step]}
                className="aph-btn primary"
              >
                {continueLabel}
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
            {phraseQuery.isError && <button type="button" onClick={() => void phraseQuery.refetch()}>Retry loading phrase</button>}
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
                    {activeSlot === 'phrase' ? 'Analyzing Speech…' : 'Upload Phrase Audio/Video'}
                  </span>
                  <input
                    type="file"
                    disabled={!phraseQuery.data?.phrase}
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
                  restored={saved('presence_phrase')}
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
                      {activeSlot === 'headturn' ? 'Checking Video…' : 'Upload Head-Turn Video'}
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
                  restored={saved('presence_headturn')}
                  okLabel="Head turn & face match verified"
                />
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={goNext} disabled={busy || !complete[step]}
                className="aph-btn primary"
              >
                {continueLabel}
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
                  {activeSlot === 'screening' ? 'Verifying Recording…' : 'Upload Screening Video/Audio'}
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
                  restored={saved('screening')}
              okLabel="Screening recording verified & saved"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={goNext} disabled={busy || !complete[step]}
                className="aph-btn primary"
              >
                {continueLabel}
              </button>
            </div>
          </div>
        </Panel>
      )}

      {/* Step 5: Sealed */}
      {step === 'sealed' && (
        <Panel
          title="Submission received"
          note="Thank you — everything recorded is visible on your Application progress"
        >
          <div className="flex flex-col gap-5">
            <div className="flex items-center gap-3 text-sm text-[var(--ink)]">
              <Sparkles className="w-5 h-5 text-[var(--seam)]" />
              <span>Your uploads were saved. The hiring team can review any outstanding checks.</span>
            </div>
            <FourPearlRow proofState={state} />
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
      </fieldset>
    </div>
  )
}
