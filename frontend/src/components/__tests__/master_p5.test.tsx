import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { OfferViewPage } from '@/routes/passage/OfferViewPage'
import { YourDataPage } from '@/routes/passage/YourDataPage'
import { DecisionRoomPage } from '@/routes/studio/DecisionRoomPage'
import { HandoverGatePage } from '@/routes/studio/HandoverGatePage'
import { OfferComposerPage } from '@/routes/studio/OfferComposerPage'

function wrap(ui: React.ReactElement, initialEntry = '/') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialEntry]}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Master Plan P5 Decision Room, Offer, Handover Gate & Your Data UI', () => {
  it('renders Decision Room with sealed ratings until Reveal All highlights spread', async () => {
    wrap(
      <Routes>
        <Route path="/studio/cases/:id/decide" element={<DecisionRoomPage />} />
      </Routes>,
      '/studio/cases/case_arjun/decide',
    )

    expect(await screen.findByText('Arjun Menon')).toBeInTheDocument()
    expect(screen.getAllByText('Sealed until Reveal All')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Reveal All Seals Together' }))
    expect(await screen.findByText(/Spread highlighted/i)).toBeInTheDocument()
  })

  it('renders Offer Composer, Handover Gate, Passage Offer & Your Data Inventory', async () => {
    wrap(
      <Routes>
        <Route path="/studio/cases/:id/offer" element={<OfferComposerPage />} />
      </Routes>,
      '/studio/cases/case_arjun/offer',
    )
    expect(await screen.findByText(/Max joining horizon: 120 days/i)).toBeInTheDocument()

    wrap(
      <Routes>
        <Route path="/studio/cases/:id/day-one" element={<HandoverGatePage />} />
      </Routes>,
      '/studio/cases/case_arjun/day-one',
    )
    expect(await screen.findByText('Left Door · Day One Capsule Anchor')).toBeInTheDocument()

    wrap(
      <Routes>
        <Route path="/p/:token/offer" element={<OfferViewPage />} />
      </Routes>,
      '/p/sample_tok/offer',
    )
    expect(await screen.findByText(/Offer · Backend Engineer/i)).toBeInTheDocument()

    wrap(
      <Routes>
        <Route path="/p/:token/data" element={<YourDataPage />} />
      </Routes>,
      '/p/sample_tok/data',
    )
    expect(await screen.findByText('Masked Aadhaar (•••• 7164)')).toBeInTheDocument()
  })
})
