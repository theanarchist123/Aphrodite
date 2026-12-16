import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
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
