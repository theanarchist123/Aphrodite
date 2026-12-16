import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { ChallengeRoomPage } from '@/routes/passage/ChallengeRoomPage'
import { DoubtDeskPage } from '@/routes/studio/DoubtDeskPage'

function wrap(ui: React.ReactElement, initialEntry = '/') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialEntry]}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Master Plan P4 Doubts & Challenge Room UI', () => {
  it('renders Doubt Desk Resolution Path, sensor dismissal rate, and Constellation for identity_shared', async () => {
    wrap(
      <Routes>
        <Route path="/studio/doubts" element={<DoubtDeskPage />} />
      </Routes>,
      '/studio/doubts',
    )

    expect((await screen.findAllByText('Rohan Kulkarni')).length).toBeGreaterThanOrEqual(2)
    expect(screen.getByLabelText('Resolution path')).toBeInTheDocument()
    expect(screen.getByText(/were dismissed/i)).toBeInTheDocument()
    fireEvent.click(screen.getByText('Devon Verma'))
    expect(await screen.findByText(/CASE-0106 · Security Analyst/)).toBeInTheDocument()
  })

  it('opens the requested review and hides challenge actions for a resolved review', async () => {
    wrap(<Routes><Route path="/studio/doubts" element={<DoubtDeskPage />} /></Routes>, '/studio/doubts?review=dbt_arjun_voice')
    expect((await screen.findAllByText('Arjun Menon')).length).toBeGreaterThanOrEqual(2)
    expect(screen.queryByRole('heading', { name: 'Request an additional check' })).not.toBeInTheDocument()
    expect(screen.getByText(/Confirmed live 4-minute/)).toBeInTheDocument()
  })

  it('renders Challenge Room Three Doors cleanly with no accusatory language', async () => {
    wrap(
      <Routes>
        <Route path="/p/:token/doubt/:id" element={<ChallengeRoomPage />} />
      </Routes>,
      '/p/sample_tok/doubt/dbt_sample',
    )

    expect(await screen.findByText('Complete an additional check')).toBeInTheDocument()
    expect(screen.getByText('Record again')).toBeInTheDocument()
    expect(screen.getByText('Quick live call')).toBeInTheDocument()
    expect(screen.getByText('Explain in writing')).toBeInTheDocument()
    expect(screen.queryByText(/\bfraud\b/i)).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('Record again'))
    expect(screen.getByText(/Attach calmer clip/i)).toBeInTheDocument()
  })
})
