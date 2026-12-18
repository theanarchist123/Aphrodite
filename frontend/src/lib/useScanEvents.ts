import { useEffect, useState } from 'react'
import type { StageEvent } from '@/lib/types'

export function useScanEvents(scanId: string | null) {
  const [event, setEvent] = useState<StageEvent | null>(null)
  const [connected, setConnected] = useState(false)

  useEffect(() => {
    if (!scanId) {
      setEvent(null)
      setConnected(false)
      return
    }

    const source = new EventSource(`/api/analyze/${encodeURIComponent(scanId)}/events`)
    setConnected(true)
    source.onopen = () => setConnected(true)

    const handleMessage = (raw: MessageEvent) => {
      try {
        const parsed = JSON.parse(raw.data as string) as StageEvent
        setEvent(parsed)
        if (parsed.status === 'complete' || parsed.status === 'failed') {
          source.close()
          setConnected(false)
        }
      } catch {
        // ignore malformed event payload
      }
    }

    const stages = ['separate', 'detect', 'examine', 'fuse', 'report', 'complete', 'failed']
    stages.forEach((stage) => {
      source.addEventListener(stage, handleMessage as EventListener)
    })
    source.onmessage = handleMessage
    source.onerror = () => {
      setConnected(false)
    }

    return () => {
      source.close()
      setConnected(false)
    }
  }, [scanId])

  return { event, connected }
}
