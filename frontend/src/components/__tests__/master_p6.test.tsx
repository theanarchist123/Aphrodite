import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import * as studioAuth from '@/lib/studio-auth'
import { InsightsPage } from '@/routes/studio/InsightsPage'

describe('Master Plan P6 Insights UI', () => {
  it('renders The Delta, Sensor Report Card (>40% warning), Fairness Lens (>=20 guard), and Burden', async () => {
    vi.spyOn(studioAuth, 'useStudioAuth').mockReturnValue({
      auth: {
        user: { id: 'u1', email: 'priya@northwind.dev', name: 'Priya Nair' },
        workspace: {
          id: 'ws_northwind',
          name: 'Northwind Labs',
          domain: 'northwind.dev',
          domain_status: 'verified',
          signing_pubkey: 'pk',
          charter: {},
          created_at: '2026-11-01T00:00:00Z',
        },
        role: 'owner',
      },
      loading: false,
      connectionError: false,
      sampleMode: true,
      enterSampleMode: () => {},
      exitSampleMode: async () => {},
      completeSignIn: () => {},
      refreshAuth: async () => {},
    })

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/studio/insights']}>
          <Routes>
            <Route path="/studio/insights" element={<InsightsPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(await screen.findByText('The Delta')).toBeInTheDocument()
    expect(screen.getByText(/High false alarms \(>40% dismissed\)/i)).toBeInTheDocument()
    expect(screen.getByText(/Groups with < 20 cases are suppressed/i)).toBeInTheDocument()
    expect(screen.getByText('laptop_webcam')).toBeInTheDocument()
    expect(screen.getByText('Candidate Burden')).toBeInTheDocument()
  })
})
