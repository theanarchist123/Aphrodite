import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { InviteLandingPage } from '@/routes/passage/InviteLandingPage'
import { StudioAuthProvider, useStudioAuth } from '@/lib/studio-auth'
import { fetchMe, uploadProofRoomStep } from '@/lib/studio-api'
import { PassagePage } from '@/routes/passage/PassagePage'
import { ProofRoomPage } from '@/routes/passage/ProofRoomPage'
import { LedgerPage } from '@/routes/studio/LedgerPage'

function wrap(ui: React.ReactElement, initialEntry = '/') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialEntry]}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Master Plan P2 Proof Room, Passage & Ledger UI', () => {
  it('renders Proof Room quiet capture sanctuary with tuning & anchor steps', async () => {
    wrap(
      <Routes>
        <Route path="/p/:token/room" element={<ProofRoomPage />} />
      </Routes>,
      '/p/sample_token/room',
    )

    expect(screen.getByText('Verify your identity')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Anchor ID & Selfie/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue to ID and selfie →' })).toBeInTheDocument()
  })

  it('renders Candidate Passage Application progress with resolved kintsugi pearl', async () => {
    wrap(
      <Routes>
        <Route path="/p/:token/journey" element={<PassagePage />} />
      </Routes>,
      '/p/sample_token/journey',
    )

    expect(await screen.findByText('Arjun Menon')).toBeInTheDocument()
    expect(screen.getByText('Your verification status')).toBeInTheDocument()
    expect(screen.getByText('Masked Aadhaar (•••• 7164)')).toBeInTheDocument()
  })

  it('renders Studio Ledger with Four Pillars and Golden Thread', async () => {
    wrap(
      <Routes>
        <Route path="/studio/cases/:id" element={<LedgerPage />} />
      </Routes>,
      '/studio/cases/case_arjun',
    )

    expect(await screen.findByText('Arjun Menon')).toBeInTheDocument()
    expect(screen.getByLabelText('Verification checks')).toBeInTheDocument()
    expect(screen.getByText('Verification history')).toBeInTheDocument()
    expect(screen.getByText(/Resolved after review/i)).toBeInTheDocument()
  })
})

afterEach(() => vi.unstubAllGlobals())

it('keeps a service outage distinct from an invalid invite', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })))
  wrap(<Routes><Route path="/p/:token" element={<InviteLandingPage />} /></Routes>, '/p/live')
  expect(await screen.findByText('Unable to reach the invitation service')).toBeInTheDocument()
  expect(screen.queryByText(/expired/)).toBeNull()
})

it('resumes screening, waits for upload confirmation, and restores a submitted room', async () => {
  let finish!: (response: Response) => void
  let submitted = false
  const room = {
    required: ['identity_anchor', 'selfie', 'screening'],
    saved: ['identity_anchor', 'selfie'], missing: ['screening'], started: true,
  }
  const api = vi.fn(async (url: string) => {
    if (url.endsWith('/room/screening')) return new Promise<Response>((resolve) => { finish = resolve })
    if (url.endsWith('/room/submit')) {
      submitted = true
      return Response.json({ ...room, submitted })
    }
    if (url.endsWith('/journey')) return Response.json({
      case: { role_title: 'Engineer' }, recipe: { steps: [] }, room: { ...room, submitted },
    })
    return Response.json({ phrase: 'test phrase' })
  })
  vi.stubGlobal('fetch', api)
  const renderRoom = () => wrap(
    <Routes><Route path="/p/:token/room" element={<ProofRoomPage />} /></Routes>, '/p/live/room',
  )
  const page = renderRoom()
  const button = await screen.findByRole('button', { name: 'Submit for review' })
  expect(button).toBeDisabled()
  expect(screen.queryByText('Test Camera & Mic')).toBeNull()
  fireEvent.change(page.container.querySelector('input[type=file]')!, {
    target: { files: [new File(['speech'], 'screen.wav', { type: 'audio/wav' })] },
  })
  await waitFor(() => expect(finish).toBeDefined())
  expect(button).toBeDisabled()
  expect(screen.getByRole('button', { name: /Sealed/ })).toBeDisabled()
  finish(Response.json({ complete: true, evidence_id: 'e1', verified: false, warnings: ['Review'] }))
  await waitFor(() => expect(button).toBeEnabled())
  fireEvent.click(button)
  expect(await screen.findByText('Submission received')).toBeInTheDocument()
  page.unmount()
  renderRoom()
  expect(await screen.findByText('Submission received')).toBeInTheDocument()
  expect(api.mock.calls.filter(([url]) => url.endsWith('/room/submit'))).toHaveLength(1)
})

it('distinguishes an unavailable session service from a confirmed sign-out', async () => {
  const api = vi.fn().mockResolvedValueOnce(new Response('', { status: 500 }))
    .mockResolvedValueOnce(new Response('', { status: 401 }))
  vi.stubGlobal('fetch', api)
  function Session() {
    const { connectionError, loading, refreshAuth, auth } = useStudioAuth()
    if (loading) return <span>Checking</span>
    if (connectionError) return <button onClick={() => void refreshAuth()}>Retry session</button>
    return <span>{auth ? 'Logged in' : 'Signed out'}</span>
  }
  render(<StudioAuthProvider><Session /></StudioAuthProvider>)
  const retry = await screen.findByText('Retry session')
  expect(screen.queryByText('Signed out')).toBeNull()
  fireEvent.click(retry)
  expect(await screen.findByText('Signed out')).toBeInTheDocument()
})

it('recovers a session after a gateway error without asking for another login', async () => {
  const api = vi.fn().mockResolvedValueOnce(new Response('', { status: 502 }))
    .mockResolvedValueOnce(Response.json({ role: 'owner' }))
  vi.stubGlobal('fetch', api)
  expect(await fetchMe()).toEqual({ role: 'owner' })
  expect(api).toHaveBeenCalledTimes(2)
})

it('recovers a lost final upload response without sending the recording twice', async () => {
  const api = vi.fn().mockResolvedValueOnce(new Response('', { status: 502 }))
    .mockResolvedValueOnce(Response.json({ processing: true, complete: false }, { status: 202 }))
    .mockResolvedValueOnce(Response.json({ complete: true, evidence_id: 'ev-test' }))
  vi.stubGlobal('fetch', api)
  const data = new FormData()
  data.set('upload_id', 'test-id')
  data.set('chunk_index', '2')
  data.set('total_chunks', '3')
  const result = await uploadProofRoomStep('test', 'presence', data)
  expect(result.evidence_id).toBe('ev-test')
  expect(api.mock.calls.map(([url]) => url)).toEqual([
    '/api/p/test/room/presence', '/api/p/test/uploads/test-id', '/api/p/test/uploads/test-id',
  ])
})
