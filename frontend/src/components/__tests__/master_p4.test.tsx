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

    expect(await screen.findByText('Arjun Menon (CASE-0102)')).toBeInTheDocument()
    expect(screen.getByLabelText('Resolution Path stations')).toBeInTheDocument()
    expect(screen.getByText(/were dismissed/i)).toBeInTheDocument()
    fireEvent.click(screen.getByText('Devon Verma'))
    expect(await screen.findByText('Devon Verma (CASE-0106)')).toBeInTheDocument()
  })

  it('renders Challenge Room Three Doors cleanly with no accusatory language', async () => {
    wrap(
      <Routes>
        <Route path="/p/:token/doubt/:id" element={<ChallengeRoomPage />} />
      </Routes>,
      '/p/sample_tok/doubt/dbt_sample',
    )

    expect(await screen.findByText('Three Doors to Clarify')).toBeInTheDocument()
    expect(screen.getByText('Door 1 · Record again')).toBeInTheDocument()
    expect(screen.getByText('Door 2 · Quick live call')).toBeInTheDocument()
    expect(screen.getByText('Door 3 · Ask human review')).toBeInTheDocument()
    expect(screen.queryByText(/\bfraud\b/i)).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('Door 1 · Record again'))
    expect(screen.getByText(/Attach calmer clip/i)).toBeInTheDocument()
  })
})
