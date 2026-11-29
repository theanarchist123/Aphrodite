import { useEffect, useMemo, useRef, useState } from 'react'
import type { VoiceWindow } from '@/lib/types'

export function Waveform({
  audioSrc,
  windows,
  durationS,
  currentTime,
  onSeek,
  isPlaying,
  onTogglePlay,
}: {
  audioSrc?: string
  windows: VoiceWindow[]
  durationS: number
  currentTime: number
  onSeek: (t: number) => void
  isPlaying: boolean
  onTogglePlay: () => void
}) {
  const waveRef = useRef<HTMLDivElement>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [hasRealAudio, setHasRealAudio] = useState(false)

  useEffect(() => {
    if (!audioSrc) {
      setHasRealAudio(false)
      return
    }
    const audio = new Audio(audioSrc)
    audioRef.current = audio
    const onCanPlay = () => setHasRealAudio(true)
    const onErr = () => setHasRealAudio(false)
    const onTime = () => onSeek(audio.currentTime)
    audio.addEventListener('canplay', onCanPlay)
    audio.addEventListener('error', onErr)
    audio.addEventListener('timeupdate', onTime)
    return () => {
      audio.pause()
      audio.removeEventListener('canplay', onCanPlay)
      audio.removeEventListener('error', onErr)
      audio.removeEventListener('timeupdate', onTime)
    }
  }, [audioSrc, onSeek])

  useEffect(() => {
    const audio = audioRef.current
    if (!audio || !hasRealAudio) return
    if (isPlaying) {
      void audio.play().catch(() => {})
    } else {
      audio.pause()
    }
  }, [isPlaying, hasRealAudio])

  const bars = useMemo(() => {
    const count = 96
    const dur = Math.max(durationS, 1)
    return Array.from({ length: count }, (_, i) => {
      const t = (i / count) * dur
      const amp = 16 + Math.abs(Math.sin(i * 1.7) * Math.sin(i * 0.23 + 1)) * 74 + ((i * 37) % 10)
      const flagged = windows.some((w) => w.score >= 0.5 && t >= w.start && t <= w.end)
      return {
        height: Math.min(100, amp),
        flagged,
        played: t <= currentTime,
      }
    })
  }, [durationS, windows, currentTime])

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 18 }}>
      <button
        type="button"
        onClick={onTogglePlay}
        aria-label={isPlaying ? 'Pause' : 'Play'}
        style={{
          width: 46,
          height: 46,
          borderRadius: '50%',
          flex: 'none',
          border: 0,
          background: 'var(--ink)',
          color: 'var(--bg)',
          fontSize: 13,
        }}
      >
        {isPlaying ? '❚❚' : '▶'}
      </button>

      <div
        ref={waveRef}
        role="slider"
        tabIndex={0}
        aria-label="Audio timeline"
        aria-valuemin={0}
        aria-valuemax={Math.round(durationS)}
        aria-valuenow={Math.round(currentTime)}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect()
          if (!rect.width) return
          const target = Math.max(0, Math.min(durationS, ((e.clientX - rect.left) / rect.width) * durationS))
          if (audioRef.current && hasRealAudio) audioRef.current.currentTime = target
          onSeek(target)
        }}
        style={{
          flex: 1,
          minWidth: 0,
          display: 'flex',
          alignItems: 'center',
          gap: 2,
          height: 76,
          cursor: 'pointer',
        }}
      >
        {bars.map((b, idx) => (
          <i
            key={idx}
            style={{
              flex: 1,
              height: `${b.height}%`,
              borderRadius: 2,
              minWidth: 1,
              background: b.flagged ? 'var(--crit)' : b.played ? 'var(--ink)' : 'var(--ink-3)',
              opacity: b.flagged ? (b.played ? 1 : 0.85) : b.played ? 1 : 0.45,
            }}
          />
        ))}
      </div>
    </div>
  )
}
