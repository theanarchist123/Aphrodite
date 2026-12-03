import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { FourPearlRow, ProofGlyph } from '@/components/studio/ProofGlyph'
import { StudioAuthProvider } from '@/lib/studio-auth'
import { ThemeProvider } from '@/lib/theme'
import { LandingPage } from '@/routes/public/LandingPage'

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
    expect(screen.getByLabelText('Handover: Resolved (kintsugi seam)')).toBeInTheDocument()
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
