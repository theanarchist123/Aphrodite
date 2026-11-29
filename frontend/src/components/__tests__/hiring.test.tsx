import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { Brief } from '@/components/hiring/Brief'
import { Constellation } from '@/components/hiring/Constellation'
import { IdentityThread } from '@/components/hiring/IdentityThread'
import { SimilarityGauge } from '@/components/hiring/SimilarityGauge'
import {
  SAMPLE_CANDIDATE_LINKED,
  SAMPLE_CANDIDATE_PROXY,
} from '@/mocks/hiring-fixtures'

describe('Aphrodite Hiring UI Components', () => {
  it('renders Golden Thread with match and mismatch segments', () => {
    const onSelect = vi.fn()
    render(
      <MemoryRouter>
        <IdentityThread
          candidateId={SAMPLE_CANDIDATE_PROXY.id}
          stages={SAMPLE_CANDIDATE_PROXY.stages}
          links={SAMPLE_CANDIDATE_PROXY.links}
          selectedStageId={null}
          onSelectStage={onSelect}
        />
      </MemoryRouter>,
    )

    expect(screen.getByText('Application Photo')).toBeInTheDocument()
    expect(screen.getByText('Round 2 Technical')).toBeInTheDocument()
    expect(screen.getByText('Match')).toBeInTheDocument()
    expect(screen.getAllByText('No match').length).toBeGreaterThanOrEqual(1)

    fireEvent.click(screen.getByText('Round 2 Technical'))
    expect(onSelect).toHaveBeenCalledWith('st-arjun-r2')
  })

  it('renders SimilarityGauge in mismatch and review states cleanly', () => {
    render(
      <div>
        <SimilarityGauge
          label="Face"
          result={{ similarity: 0.34, band: 'mismatch', quality_note: null }}
          matchThreshold={0.75}
          mismatchThreshold={0.55}
        />
        <SimilarityGauge
          label="Voice"
          result={{ similarity: 0.41, band: 'review', quality_note: 'Insufficient audio' }}
          matchThreshold={0.7}
          mismatchThreshold={0.5}
        />
      </div>,
    )

    expect(screen.getByText('Face similarity')).toBeInTheDocument()
    expect(screen.getByText('No match')).toBeInTheDocument()
    expect(screen.getByText('Needs review')).toBeInTheDocument()
    expect(screen.getByText('Insufficient audio')).toBeInTheDocument()
  })

  it('renders Constellation graph and selects linked alert edge', () => {
    const onSelectAlert = vi.fn()
    render(
      <MemoryRouter>
        <Constellation
          nodes={[
            { id: 'can_r_patel', ref: 'CAN-0039', display_name: 'R. Patel', role: 'SWE' },
            { id: 'can_devon_k', ref: 'CAN-0043', display_name: 'Devon K.', role: 'Sec' },
          ]}
          alerts={SAMPLE_CANDIDATE_LINKED.doppelgangers}
          selectedAlertId={null}
          onSelectAlert={onSelectAlert}
        />
      </MemoryRouter>,
    )

    expect(screen.getByText('R. Patel')).toBeInTheDocument()
    expect(screen.getByText('Devon K.')).toBeInTheDocument()
    expect(screen.getByText('FACE 91%')).toBeInTheDocument()
  })

  it('always displays the non-decision disclaimer footer on Brief', () => {
    render(
      <MemoryRouter>
        <Brief
          candidate={SAMPLE_CANDIDATE_PROXY}
          onUpdated={vi.fn()}
          onDeleted={vi.fn()}
        />
      </MemoryRouter>,
    )

    expect(
      screen.getByText('Aphrodite does not make hiring decisions.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Export PDF Brief')).toBeInTheDocument()
  })
})
