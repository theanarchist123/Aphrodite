import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { ClaimMapPage } from '@/routes/studio/ClaimMapPage'
import { ExhibitPage } from '@/routes/studio/ExhibitPage'
import { PrompterPage } from '@/routes/studio/PrompterPage'
import { RiverPage } from '@/routes/studio/RiverPage'

function wrap(ui: React.ReactElement, initialEntry = '/') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialEntry]}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Master Plan P3 Ability UI (Résumé review, Prompter, Exhibit, River)', () => {
  it('renders Résumé review Experience to discuss with mandatory AI honesty notice', async () => {
    wrap(
      <Routes>
        <Route path="/studio/cases/:id/claims" element={<ClaimMapPage />} />
      </Routes>,
      '/studio/cases/case_ananya/claims',
    )

    const matches = await screen.findAllByText(
      /Led zero-downtime Postgres partitioning migration at FinStack/i,
    )
    expect(matches.length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText(/Aphrodite never scores the candidate\./i)).toBeInTheDocument()
  })

  it('renders Prompter with 3-rung Depth Ladder & sealed rating option', async () => {
    wrap(
      <Routes>
        <Route path="/studio/interviews/:id" element={<PrompterPage />} />
      </Routes>,
      '/studio/interviews/iv_sample',
    )

    expect(await screen.findByText('Arjun Menon')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'during' }))
    expect(screen.getByText('Rung 1')).toBeInTheDocument()
    expect(screen.getByText('Rung 2')).toBeInTheDocument()
    expect(screen.getByText('Rung 3')).toBeInTheDocument()
  })

  it('renders Exhibit Card and The River with Table toggle', async () => {
    wrap(
      <Routes>
        <Route path="/studio/cases/:id/exhibits/:eid" element={<ExhibitPage />} />
      </Routes>,
      '/studio/cases/case_arjun/exhibits/ev_arjun_1',
    )
    expect(await screen.findByText('Round 1 Deep Dive Recording')).toBeInTheDocument()

    wrap(
      <Routes>
        <Route path="/studio/roles/:id" element={<RiverPage />} />
      </Routes>,
      '/studio/roles/role_be',
    )
    expect(await screen.findByText('Backend Engineer')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Table View' }))
    expect(screen.getByText('Candidates Table')).toBeInTheDocument()
    expect(screen.getByText('Rohan Kulkarni').closest('tr')).toHaveTextContent('interview')
    expect(screen.queryByText('interview_1')).not.toBeInTheDocument()
  })
})
