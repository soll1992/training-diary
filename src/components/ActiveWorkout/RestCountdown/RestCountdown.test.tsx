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
    const onComplete = vi.fn<() => void>()
    render(<RestCountdown endsAt={start + 90_000} onComplete={onComplete} />)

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
    expect(screen.getByText('Отдых завершён').getAttribute('aria-live')).toBe('polite')
    act(() => {
      globalThis.dispatchEvent(new Event('pageshow'))
    })
    expect(onComplete).toHaveBeenCalledOnce()
  })

  it('подаёт сигнал при возврате после окончания таймера в фоне', () => {
    vi.useFakeTimers()
    const start = Date.UTC(2026, 11, 4, 12)
    vi.setSystemTime(start)
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    const onComplete = vi.fn<() => void>()
    render(<RestCountdown endsAt={start + 1000} onComplete={onComplete} />)

    hidden.mockReturnValue(true)
    fireEvent(document, new Event('visibilitychange'))
    vi.setSystemTime(start + 2000)
    expect(onComplete).not.toHaveBeenCalled()

    hidden.mockReturnValue(false)
    fireEvent(document, new Event('visibilitychange'))
    expect(screen.getByText('Отдых завершён')).toBeDefined()
    expect(onComplete).toHaveBeenCalledOnce()
  })

  it('игнорирует отменённый и ранее завершённый таймеры', async () => {
    vi.useFakeTimers()
    const start = Date.UTC(2026, 11, 4, 12)
    vi.setSystemTime(start)
    const onComplete = vi.fn<() => void>()
    const { rerender } = render(<RestCountdown endsAt={start + 1000} onComplete={onComplete} />)

    rerender(<RestCountdown endsAt={null} onComplete={onComplete} />)
    await act(() => vi.advanceTimersByTimeAsync(2000))
    expect(screen.getByText('Таймер отдыха не запущен')).toBeDefined()

    rerender(<RestCountdown endsAt={start + 1000} onComplete={onComplete} />)
    expect(screen.getByText('Отдых завершён')).toBeDefined()
    expect(onComplete).not.toHaveBeenCalled()
  })
})
