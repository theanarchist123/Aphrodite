import { http, HttpResponse } from 'msw'
import {
  SAMPLE_HISTORY_ITEMS,
  SAMPLE_STATS,
  SAMPLE_VIDEO_REPORT,
} from '@/mocks/fixtures'
import {
  SAMPLE_ALERTS,
  SAMPLE_CANDIDATES,
  SAMPLE_COMPARE_RESULT,
  SAMPLE_HIRING_STATS,
} from '@/mocks/hiring-fixtures'

export const handlers = [
  http.get('/api/', () =>
    HttpResponse.json({
      status: 'ok',
      service: 'Aphrodite Mock API',
      version: '1.0.0',
      models_loaded: { image: true, audio: true, whisper: true, face_landmarker: true },
      llm_providers: ['template'],
    }),
  ),

  http.post('/api/analyze', async () =>
    HttpResponse.json(
      {
        scan_id: SAMPLE_VIDEO_REPORT.scan_id,
        case_number: SAMPLE_VIDEO_REPORT.case_number,
        status: 'queued',
      },
      { status: 202 },
    ),
  ),

  http.get('/api/analyze/:id', ({ params }) => {
    if (params.id === SAMPLE_VIDEO_REPORT.scan_id || params.id === 'sample') {
      return HttpResponse.json(SAMPLE_VIDEO_REPORT)
    }
    return HttpResponse.json(
      {
        error: {
          code: 'scan_not_found',
          message: 'This scan case could not be found.',
          hint: 'Open the sample case or start a new examination.',
        },
      },
      { status: 404 },
    )
  }),

  http.get('/api/history', () =>
    HttpResponse.json({
      items: SAMPLE_HISTORY_ITEMS,
      next_cursor: null,
    }),
  ),

  http.get('/api/history/stats', () => HttpResponse.json(SAMPLE_STATS)),

  http.get('/api/candidates', () =>
    HttpResponse.json({
      items: SAMPLE_CANDIDATES,
      next_cursor: null,
    }),
  ),

  http.get('/api/candidates/:id', ({ params }) => {
    const found = SAMPLE_CANDIDATES.find((c) => c.id === params.id)
    if (!found) {
      return HttpResponse.json(
        { error: { code: 'candidate_not_found', message: 'Not found', hint: '' } },
        { status: 404 },
      )
    }
    return HttpResponse.json(found)
  }),

  http.get('/api/candidates/:id/compare', () => HttpResponse.json(SAMPLE_COMPARE_RESULT)),

  http.post('/api/hiring/compare', () => HttpResponse.json(SAMPLE_COMPARE_RESULT)),

  http.get('/api/alerts', () =>
    HttpResponse.json({
      alerts: SAMPLE_ALERTS,
      nodes: SAMPLE_CANDIDATES.map((c) => ({
        id: c.id,
        ref: c.ref,
        display_name: c.display_name,
        role: c.role,
      })),
    }),
  ),

  http.patch('/api/alerts/:id', async ({ params, request }) => {
    const body = (await request.json()) as { status: 'dismissed' | 'confirmed'; note: string }
    const base = SAMPLE_ALERTS.find((a) => a.id === params.id) ?? SAMPLE_ALERTS[0]
    return HttpResponse.json({
      ...base,
      status: body.status,
      note: body.note,
    })
  }),

  http.get('/api/hiring/stats', () => HttpResponse.json(SAMPLE_HIRING_STATS)),
]
