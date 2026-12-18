import { useEffect, useState } from 'react'
import { ApiClientError, fetchScan } from '@/lib/api'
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
    let active = true
    let checkingStatus = false
    source.onopen = () => setConnected(true)

    const finish = (status: 'complete' | 'failed', message: string) => {
      source.close()
      setConnected(false)
      setEvent({
        scan_id: scanId,
        status,
        stage: status,
        message,
        progress: 100,
      })
    }

    const handleMessage = (raw: MessageEvent) => {
      try {
        const parsed = JSON.parse(raw.data as string) as StageEvent
        setEvent(parsed)
        if (parsed.status === 'complete' || parsed.status === 'failed') {
          finish(parsed.status, parsed.message)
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
      if (checkingStatus) return
      checkingStatus = true
      void fetchScan(scanId)
        .then((scan) => {
          if (!active) return
          if (scan.status === 'complete') {
            finish('complete', 'Scan complete.')
          } else if (scan.status === 'failed') {
            finish('failed', `Scan failed: ${scan.error || 'Processing failed.'}`)
          }
        })
        .catch((error: unknown) => {
          if (!active) return
          if (error instanceof ApiClientError && error.status === 404) {
            finish(
              'failed',
              'This scan is no longer available. It may have been lost during a backend restart; please upload it again.',
            )
          }
        })
        .finally(() => {
          checkingStatus = false
        })
    }

    return () => {
      active = false
      source.close()
      setConnected(false)
    }
  }, [scanId])

  return { event, connected }
}
