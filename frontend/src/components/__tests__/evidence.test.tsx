import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Filmstrip } from '@/components/evidence/Filmstrip'
import { Playbook } from '@/components/evidence/Playbook'
import { VerdictText } from '@/components/evidence/VerdictText'
import { SAMPLE_VIDEO_REPORT } from '@/mocks/fixtures'

describe('Evidence UI components', () => {
  it('renders VerdictText summary highlights and citation chips', () => {
    render(<VerdictText verdict={SAMPLE_VIDEO_REPORT.verdict!} />)
    expect(screen.getByText(/Forensic verdict/i)).toBeInTheDocument()
    expect(screen.getByText(/↘ frame-11/i)).toBeInTheDocument()
    expect(screen.getByText(/↘ seg-1/i)).toBeInTheDocument()
  })

  it('calls onSelectFrame when clicking a Filmstrip frame', () => {
    const onSelect = vi.fn()
    render(
      <Filmstrip
        scanId={SAMPLE_VIDEO_REPORT.scan_id}
        frames={SAMPLE_VIDEO_REPORT.face!.frames.slice(0, 4)}
        selectedFrame={0}
        onSelectFrame={onSelect}
        isSample
      />,
    )
    const frameBtn = screen.getByText('#2').closest('button')
    expect(frameBtn).toBeTruthy()
    fireEvent.click(frameBtn!)
    expect(onSelect).toHaveBeenCalledWith(2, 2)
  })

  it('toggles Playbook checklist progress', () => {
    render(
      <Playbook
        scanId={SAMPLE_VIDEO_REPORT.scan_id}
        actions={SAMPLE_VIDEO_REPORT.actions}
        isSample
      />,
    )
    expect(screen.getByText('0 of 4 done')).toBeInTheDocument()
    const firstCheckbox = screen.getByRole('checkbox', { name: /Hold the payment/i })
    fireEvent.click(firstCheckbox)
    expect(screen.getByText('1 of 4 done')).toBeInTheDocument()
  })
})
