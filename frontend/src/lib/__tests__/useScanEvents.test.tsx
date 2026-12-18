import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useScanEvents } from '@/lib/useScanEvents'

class MockEventSource {
  static latest: MockEventSource | null = null
  onopen: ((event: Event) => void) | null = null
  onerror: ((event: Event) => void) | null = null
  addEventListener = vi.fn()
  close = vi.fn()

  constructor(readonly url: string) {
    MockEventSource.latest = this
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  MockEventSource.latest = null
})

describe('useScanEvents', () => {
  it('surfaces a missing scan when the progress stream errors', async () => {
    vi.stubGlobal('EventSource', MockEventSource)
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        json: async () => ({
          error: {
            code: 'scan_not_found',
            message: 'This scan case could not be found.',
            hint: 'Start a new scan from Analyze.',
          },
        }),
      }),
    )

    const { result } = renderHook(() => useScanEvents('missing-scan'))
    act(() => MockEventSource.latest?.onerror?.(new Event('error')))

    await waitFor(() => {
      expect(result.current.event).toMatchObject({
        status: 'failed',
        stage: 'failed',
        message: expect.stringContaining('backend restart'),
      })
    })
    expect(result.current.connected).toBe(false)
    expect(MockEventSource.latest?.close).toHaveBeenCalled()
  })
})
