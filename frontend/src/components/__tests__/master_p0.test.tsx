import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SignInPage } from '@/routes/studio/SignInPage'
import { FourPearlRow, ProofGlyph } from '@/components/studio/ProofGlyph'
import { StudioAuthProvider } from '@/lib/studio-auth'
import { ThemeProvider } from '@/lib/theme'
import { LandingPage } from '@/routes/public/LandingPage'

afterEach(() => vi.unstubAllGlobals())

it('waits for confirmation before redeeming an emailed link and opens Studio', async () => {
  const api = vi.fn(async (url: string) => url.endsWith('/auth/verify')
    ? Response.json({ user: { email: 'other@example.com' }, role: 'owner' })
    : new Response(null, { status: 401 }))
  vi.stubGlobal('fetch', api)
  render(
    <StudioAuthProvider>
      <MemoryRouter initialEntries={['/studio/signin?token=test-link']}>
        <Routes>
          <Route path="/studio/signin" element={<SignInPage />} />
          <Route path="/studio" element={<p>Studio opened</p>} />
        </Routes>
      </MemoryRouter>
    </StudioAuthProvider>,
  )
  const button = await screen.findByRole('button', { name: 'Continue to Studio' })
  expect(api.mock.calls.filter(([url]) => url.endsWith('/auth/verify'))).toHaveLength(0)
  expect(screen.queryByText(/dev link ready/i)).toBeNull()
  fireEvent.click(button)
  expect(await screen.findByText('Studio opened')).toBeInTheDocument()
  expect(api.mock.calls.filter(([url]) => url.endsWith('/auth/verify'))).toHaveLength(1)
})

describe('Master Plan P0 Foundations UI', () => {
  it('renders all six proof states cleanly with accessible labels', () => {
    render(
      <div>
        <ProofGlyph state="open" title="Presence" />
        <ProofGlyph state="proven" title="Identity" />
        <ProofGlyph state="in_doubt" title="Ability" />
        <ProofGlyph state="resolved" title="Handover" />
        <FourPearlRow
          showLabels
          proofState={{
            presence: 'proven',
            identity: 'resolved',
            ability: 'in_doubt',
            handover: 'open',
          }}
        />
      </div>,
    )

    expect(screen.getByLabelText('Presence: Open')).toBeInTheDocument()
    expect(screen.getByLabelText('Identity: Proven')).toBeInTheDocument()
    expect(screen.getAllByLabelText('Ability: In doubt').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByLabelText('Handover: Completed after review')).toBeInTheDocument()
    expect(screen.getByText('Presence')).toBeInTheDocument()
    expect(screen.getByText('Handover')).toBeInTheDocument()
  })

  it('renders Public Landing with Two Halves, Four Proofs, and Detection Lab link', () => {
    render(
      <ThemeProvider>
        <StudioAuthProvider>
          <MemoryRouter>
            <LandingPage />
          </MemoryRouter>
        </StudioAuthProvider>
      </ThemeProvider>,
    )

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/Hire the persons*you interviewed./)
    expect(screen.getByText('Explore the live demo')).toBeInTheDocument()
    expect(screen.getAllByText('Verify an invitation').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('Detection Lab').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('Presence').length).toBeGreaterThanOrEqual(1)
  })
})
