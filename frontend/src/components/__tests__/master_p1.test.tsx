import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { CharterScroll } from '@/components/studio/CharterScroll'
import { PressedSeal } from '@/components/studio/PressedSeal'
import { ThemeProvider } from '@/lib/theme'
import { RecipeGlyph } from '@/components/studio/RecipeGlyph'
import { SAMPLE_ROLES, SAMPLE_SEAL_RESULTS, SAMPLE_WORKSPACE } from '@/mocks/master-fixtures'
import { SealCheckPage } from '@/routes/public/SealCheckPage'

describe('Master Plan P1 Roles, Seals & Invites UI', () => {
  it('renders active seal, lookalike warning, and withdrawn seal clearly', () => {
    render(
      <div>
        <PressedSeal
          seal={{
            ...SAMPLE_SEAL_RESULTS['NW7K-4QPM-2XRA']!,
            lookalike_warning: 'Lookalike domain notice: this is not infosys.com.',
          }}
        />
        <PressedSeal
          seal={{
            valid: false,
            status: 'withdrawn',
            code: 'WD01-TEST-0000',
            workspace_name: 'Acme Ltd',
            reason: 'Withdrawn on 2 Dec',
          }}
        />
      </div>,
    )

    expect(screen.getByText('Northwind Labs')).toBeInTheDocument()
    expect(screen.getByText('Lookalike domain notice: this is not infosys.com.')).toBeInTheDocument()
    expect(screen.getByText('Withdrawn on 2 Dec')).toBeInTheDocument()
  })

  it('renders RecipeGlyph, CharterScroll retention ruler, and SealCheck never-pay warning', () => {
    render(
      <ThemeProvider>
      <MemoryRouter>
        <div>
          <RecipeGlyph steps={SAMPLE_ROLES[0]!.recipe.steps} />
          <CharterScroll
            workspaceName={SAMPLE_WORKSPACE.name}
            domain={SAMPLE_WORKSPACE.domain}
            domainStatus="verified"
          />
          <SealCheckPage />
        </div>
      </MemoryRouter>
      </ThemeProvider>,
    )

    expect(screen.getByLabelText('Proof recipe strength glyph')).toBeInTheDocument()
    expect(screen.getByText('Fixed 30-Day Deletion Ruler')).toBeInTheDocument()
    expect(
      screen.getByText(
        /Real employers on Aphrodite never ask for money for interviews, training, equipment, or offers\./i,
      ),
    ).toBeInTheDocument()
  })
})
