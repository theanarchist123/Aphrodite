import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { StudioAuthProvider } from '@/lib/studio-auth'
import { CandidatesPage } from '@/routes/studio/CandidatesPage'

function renderCandidatesPage() {
  window.localStorage.setItem('aphrodite_sample_mode', '1')
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })

  return render(
    <QueryClientProvider client={queryClient}>
      <StudioAuthProvider>
        <MemoryRouter initialEntries={['/studio/candidates']}>
          <Routes>
            <Route path="/studio/candidates" element={<CandidatesPage />} />
          </Routes>
        </MemoryRouter>
      </StudioAuthProvider>
    </QueryClientProvider>,
  )
}

afterEach(() => {
  window.localStorage.removeItem('aphrodite_sample_mode')
})

describe('Studio Candidates page', () => {
  it('lists sample candidates with links to their profiles', async () => {
    renderCandidatesPage()

    const candidateLink = await screen.findByRole('link', { name: /Arjun Menon/ })

    expect(screen.getByRole('table')).toHaveTextContent('Backend Engineer')
    expect(candidateLink).toHaveAttribute('href', '/studio/cases/case_arjun')
  })

  it('searches candidates and filters those needing review', async () => {
    renderCandidatesPage()

    await screen.findByRole('link', { name: /Rohan Kulkarni/ })
    fireEvent.change(screen.getByRole('textbox', { name: 'Search candidates' }), {
      target: { value: 'Kavya' },
    })

    expect(screen.getByRole('link', { name: /Kavya Nair/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Needs review' }))
    expect(screen.getByText('No candidates match these filters.')).toBeInTheDocument()

    fireEvent.change(screen.getByRole('textbox', { name: 'Search candidates' }), {
      target: { value: '' },
    })

    expect(screen.getByRole('link', { name: /Rohan Kulkarni/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Ananya Sharma/ })).not.toBeInTheDocument()
  })
})
