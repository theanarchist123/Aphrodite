import { http, HttpResponse } from 'msw'
import {
  SAMPLE_HISTORY_ITEMS,
  SAMPLE_STATS,
  SAMPLE_VIDEO_REPORT,
} from '@/mocks/fixtures'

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
]
