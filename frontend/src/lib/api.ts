import type {
  ApiErrorBody,
  HistoryResponse,
  ScanCreateResponse,
  ScanReport,
  ScanStatusResponse,
  StatsResponse,
  UrlPreviewResponse,
} from '@/lib/types'

const API_BASE = '/api'

export class ApiClientError extends Error {
  code: string
  hint: string
  status: number

  constructor(status: number, code: string, message: string, hint = '') {
    super(message)
    this.status = status
    this.code = code
    this.hint = hint
  }
}

async function parseError(res: Response): Promise<never> {
  let body: Partial<ApiErrorBody> | null = null
  try {
    body = (await res.json()) as Partial<ApiErrorBody>
  } catch {
    // ignore JSON error
  }
  if (body?.error) {
    throw new ApiClientError(
      res.status,
      body.error.code,
      body.error.message,
      body.error.hint,
    )
  }
  throw new ApiClientError(res.status, 'request_failed', `Request failed (${res.status})`)
}

export async function uploadMediaForScan(file: File): Promise<ScanCreateResponse> {
  const form = new FormData()
  form.append('file', file)
  const res = await fetch(`${API_BASE}/analyze`, {
    method: 'POST',
    body: form,
  })
  if (!res.ok) await parseError(res)
  return res.json() as Promise<ScanCreateResponse>
}

export async function analyzeUrl(url: string): Promise<ScanCreateResponse> {
  const res = await fetch(`${API_BASE}/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  })
  if (!res.ok) await parseError(res)
  return res.json() as Promise<ScanCreateResponse>
}

export async function previewUrl(url: string): Promise<UrlPreviewResponse> {
  const res = await fetch(`${API_BASE}/ingest/preview`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  })
  if (!res.ok) await parseError(res)
  return res.json() as Promise<UrlPreviewResponse>
}

export async function fetchScan(scanId: string): Promise<ScanReport | ScanStatusResponse> {
  const res = await fetch(`${API_BASE}/analyze/${encodeURIComponent(scanId)}`)
  if (!res.ok) await parseError(res)
  return res.json() as Promise<ScanReport | ScanStatusResponse>
}

export async function toggleActionDone(
  scanId: string,
  index: number,
  done: boolean,
): Promise<{ done: boolean }> {
  const res = await fetch(
    `${API_BASE}/analyze/${encodeURIComponent(scanId)}/actions/${index}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ done }),
    },
  )
  if (!res.ok) await parseError(res)
  return res.json() as Promise<{ done: boolean }>
}

export async function deleteScan(scanId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/analyze/${encodeURIComponent(scanId)}`, {
    method: 'DELETE',
  })
  if (!res.ok) await parseError(res)
}

export async function fetchHistory(params: {
  tier?: string
  media?: string
  q?: string
  cursor?: string | null
  limit?: number
}): Promise<HistoryResponse> {
  const sp = new URLSearchParams()
  if (params.tier && params.tier !== 'ALL') sp.set('tier', params.tier)
  if (params.media && params.media !== 'all') sp.set('media', params.media)
  if (params.q) sp.set('q', params.q)
  if (params.cursor) sp.set('cursor', params.cursor)
  if (params.limit) sp.set('limit', String(params.limit))
  const res = await fetch(`${API_BASE}/history?${sp.toString()}`)
  if (!res.ok) await parseError(res)
  return res.json() as Promise<HistoryResponse>
}

export async function fetchStats(days = 14): Promise<StatsResponse> {
  const res = await fetch(`${API_BASE}/history/stats?days=${days}`)
  if (!res.ok) await parseError(res)
  return res.json() as Promise<StatsResponse>
}

export function mediaUrl(scanId: string, kind: string): string {
  return `${API_BASE}/media/${encodeURIComponent(scanId)}/${kind}`
}
