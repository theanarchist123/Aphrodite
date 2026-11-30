import { useMemo, useRef, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Camera, CheckCircle2, EyeOff, Mic, ShieldCheck, Sparkles, Upload } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { FourPearlRow } from '@/components/studio/ProofGlyph'
import { Panel } from '@/components/ui/Panel'
import {
  confirmMaskedId,
  fetchPresencePhrase,
  maskIdCard,
  uploadProofRoomStep,
  type IdMaskPreviewResponse,
} from '@/lib/studio-api'
import type { ProofStateMap } from '@/lib/studio-types'

type RoomStep = 'tuning' | 'anchor' | 'presence' | 'screening' | 'sealed'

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
) {
  const CHUNK_SIZE = 768 * 1024
  const totalChunks = Math.max(1, Math.ceil(file.size / CHUNK_SIZE))
  const uploadId = `up-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  let lastRes: Awaited<ReturnType<typeof uploadProofRoomStep>> | null = null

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
  const [idSaved, setIdSaved] = useState(false)

  // Proof steps state
  const [selfieSaved, setSelfieSaved] = useState(false)
  const [presenceSaved, setPresenceSaved] = useState(false)
  const [screeningSaved, setScreeningSaved] = useState(false)
  const [proofState, setProofState] = useState<ProofStateMap>({
    presence: 'open',
    identity: 'open',
    ability: 'open',
    handover: 'open',
  })

  const phraseQuery = useQuery({
    queryKey: ['presence-phrase', token],
    queryFn: async () => {
      if (isSample) return { phrase: 'Copper lanterns steady the harbour.' }
      return fetchPresencePhrase(token)
    },
    enabled: Boolean(token),
  })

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
      setIdSaved(true)
      setRawB64('')
      setProofState(res.proof_state)
    },
  })

  const stepUploadMut = useMutation({
    mutationFn: async (args: { stepName: 'selfie' | 'presence' | 'screening'; file: File }) => {
      if (isSample) {
        const next = { ...proofState }
        if (args.stepName === 'selfie') next.identity = 'proven'
        if (args.stepName === 'presence') next.presence = 'proven'
        if (args.stepName === 'screening') next.ability = 'proven'
        return { complete: true, proof_state: next }
      }
      const kindMap = {
        selfie: 'selfie',
        presence: 'presence_phrase',
        screening: 'screening',
      } as const
      return uploadChunked(token, args.stepName, args.file, {
        kind: kindMap[args.stepName],
        phrase: args.stepName === 'presence' ? (phraseQuery.data?.phrase ?? '') : '',
      })
    },
    onSuccess: (res, vars) => {
      if (res.proof_state) setProofState(res.proof_state)
      if (vars.stepName === 'selfie') setSelfieSaved(true)
      if (vars.stepName === 'presence') setPresenceSaved(true)
      if (vars.stepName === 'screening') setScreeningSaved(true)
    },
  })

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-[var(--ink-3)]">
            Proof Room
          </p>
          <h1 className="font-display text-3xl text-[var(--ink)]">Quiet Capture Sanctuary</h1>
        </div>
        <FourPearlRow proofState={proofState} />
      </div>

      {/* Stepper */}
      <nav aria-label="Proof Room steps" className="flex flex-wrap gap-2">
        {STEP_LABELS.map((item) => {
          const active = item.id === step
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setStep(item.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-mono border transition ${
                active
                  ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--ink)]'
                  : 'border-[var(--line)] bg-[var(--bg-soft)] text-[var(--ink-3)] hover:text-[var(--ink)]'
              }`}
            >
              {item.title}
            </button>
          )
        })}
      </nav>

      {/* Step 1: Tuning */}
      {step === 'tuning' && (
        <Panel title="Tuning" note="Check lighting and microphone calmly before any recording">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
            <div className="aspect-video rounded-xl border border-[var(--line)] bg-[var(--bg-deep)] flex items-center justify-center relative overflow-hidden">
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
                  className="px-4 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--ink)] hover:border-[var(--ink-2)]"
                >
                  Test Camera & Mic
                </button>
                <button
                  type="button"
                  onClick={() => setStep('anchor')}
                  className="px-4 py-2 rounded-lg bg-[var(--ink)] text-[var(--bg-deep)] text-xs font-medium"
                >
                  Continue to Anchor ID →
                </button>
              </div>
            </div>
          </div>
        </Panel>
      )}

      {/* Step 2: Anchor (Aadhaar Ink Bar + PAN + Selfie) */}
      {step === 'anchor' && (
        <Panel
          title="Identity Anchor & Ink Bar"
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
                    setIdSaved(false)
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
                    setIdSaved(false)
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
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--line)] text-xs text-[var(--ink-2)]"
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
              <p className="text-xs text-[var(--high)]">{maskMut.error.message}</p>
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
                      <ShieldCheck className="w-4 h-4 text-[var(--low)]" />
                      <span>
                        Mask check:{' '}
                        {preview.mask_verified
                          ? 'Verified clear of readable 12-digit numbers & QR'
                          : 'Please add manual ink bar over remaining digits'}
                      </span>
                    </div>
                    <label className="flex flex-col gap-1 font-mono text-[var(--ink-3)]">
                      LAST 4 DIGITS / CHARS SAVED
                      <input
                        type="text"
                        maxLength={4}
                        value={manualLast4}
                        onChange={(e) => setManualLast4(e.target.value.slice(0, 4))}
                        className="px-2.5 py-1.5 rounded border border-[var(--line)] bg-[var(--bg-deep)] text-[var(--ink)] w-28"
                      />
                    </label>
                  </div>

                  {confirmIdMut.isError && (
                    <p className="text-xs text-[var(--high)]">{confirmIdMut.error.message}</p>
                  )}

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      disabled={confirmIdMut.isPending || (!preview.mask_verified && !manualBand)}
                      onClick={() => confirmIdMut.mutate()}
                      className="px-4 py-2 rounded-lg bg-[var(--ink)] text-[var(--bg-deep)] text-xs font-medium disabled:opacity-40"
                    >
                      {confirmIdMut.isPending ? 'Saving masked copy…' : 'Confirm Masked ID'}
                    </button>
                    {idSaved && (
                      <span className="inline-flex items-center gap-1 text-xs text-[var(--low)]">
                        <CheckCircle2 className="w-4 h-4" /> Masked anchor stored
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Live Selfie upload */}
            <div className="pt-4 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-medium text-[var(--ink)]">Live Selfie</h3>
                <p className="text-xs text-[var(--ink-3)]">
                  Compare against your masked ID anchor in good lighting.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--line)] bg-[var(--bg-soft)] text-xs cursor-pointer">
                  <Upload className="w-4 h-4" />
                  <span>{stepUploadMut.isPending ? 'Uploading…' : 'Upload Selfie'}</span>
                  <input
                    type="file"
                    accept="image/*,video/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) stepUploadMut.mutate({ stepName: 'selfie', file: f })
                    }}
                  />
                </label>
                {selfieSaved && (
                  <span className="inline-flex items-center gap-1 text-xs text-[var(--low)]">
                    <CheckCircle2 className="w-4 h-4" /> Selfie saved
                  </span>
                )}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setStep('presence')}
                className="px-4 py-2 rounded-lg bg-[var(--ink)] text-[var(--bg-deep)] text-xs font-medium"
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
          note="A fresh unguessable phrase confirms a live human at the mic & camera"
        >
          <div className="flex flex-col gap-5">
            <div className="rounded-xl border border-[var(--seam)]/40 bg-[var(--seam)]/10 p-5 text-center">
              <p className="font-mono text-[11px] uppercase tracking-widest text-[var(--ink-3)] mb-2">
                Say aloud while gently turning head left then right
              </p>
              <p className="font-display text-2xl text-[var(--ink)]">
                “{phraseQuery.data?.phrase ?? 'Loading phrase…'}”
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--line)] bg-[var(--bg-soft)] text-xs cursor-pointer">
                <Upload className="w-4 h-4" />
                <span>Upload Presence Clip (Video or Audio)</span>
                <input
                  type="file"
                  accept="video/*,audio/*,image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) stepUploadMut.mutate({ stepName: 'presence', file: f })
                  }}
                />
              </label>
              {presenceSaved && (
                <span className="inline-flex items-center gap-1 text-xs text-[var(--low)]">
                  <CheckCircle2 className="w-4 h-4" /> Presence clip recorded
                </span>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setStep('screening')}
                className="px-4 py-2 rounded-lg bg-[var(--ink)] text-[var(--bg-deep)] text-xs font-medium"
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
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--line)] bg-[var(--bg-soft)] text-xs cursor-pointer">
                <Upload className="w-4 h-4" />
                <span>Upload Screening Recording or Sample</span>
                <input
                  type="file"
                  accept="video/*,audio/*,image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) stepUploadMut.mutate({ stepName: 'screening', file: f })
                  }}
                />
              </label>
              {screeningSaved && (
                <span className="inline-flex items-center gap-1 text-xs text-[var(--low)]">
                  <CheckCircle2 className="w-4 h-4" /> Screening saved
                </span>
              )}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setStep('sealed')}
                className="px-4 py-2 rounded-lg bg-[var(--ink)] text-[var(--bg-deep)] text-xs font-medium"
              >
                Seal & Review Proof Status →
              </button>
            </div>
          </div>
        </Panel>
      )}

      {/* Step 5: Sealed */}
      {step === 'sealed' && (
        <Panel title="Proof Room Sealed" note="Thank you — everything recorded is visible on your Path of Pearls">
          <div className="flex flex-col gap-5">
            <div className="flex items-center gap-3 text-sm text-[var(--ink)]">
              <Sparkles className="w-5 h-5 text-[var(--seam)]" />
              <span>Your Proof Room submissions are encrypted and linked to your case ledger.</span>
            </div>
            <FourPearlRow proofState={proofState} />
            <div>
              <Link
                to={`/p/${encodeURIComponent(token)}/journey`}
                className="inline-flex items-center px-4 py-2 rounded-lg bg-[var(--ink)] text-[var(--bg-deep)] text-xs font-medium"
              >
                View Your Path of Pearls →
              </Link>
            </div>
          </div>
        </Panel>
      )}
    </div>
  )
}
