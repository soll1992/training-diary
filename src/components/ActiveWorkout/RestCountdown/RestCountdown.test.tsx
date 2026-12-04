import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { RestCountdown } from './RestCountdown'

describe('Отсчёт отдыха', () => {
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('пересчитывает остаток по сроку окончания при возврате из фона', async () => {
    vi.useFakeTimers()
    const start = Date.UTC(2026, 11, 4, 12)
    vi.setSystemTime(start)
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    render(<RestCountdown endsAt={start + 90_000} />)

    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(screen.getByRole('timer').textContent).toBe('1:29')

    hidden.mockReturnValue(true)
    fireEvent(document, new Event('visibilitychange'))
    vi.setSystemTime(start + 87_500)
    hidden.mockReturnValue(false)
    fireEvent(document, new Event('visibilitychange'))
    expect(screen.getByRole('timer').textContent).toBe('0:03')

    await act(() => vi.advanceTimersByTimeAsync(2500))
    expect(screen.queryByRole('timer')).toBeNull()
    expect(screen.getByText('Отдых завершён')).toBeDefined()
  })
})
