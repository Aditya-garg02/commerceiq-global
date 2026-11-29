import { describe, expect, it } from 'vitest'
import { money, change, dateOffset, prettyDate } from './format'

describe('dashboard formatting', () => {
  it('keeps BRL and zero amounts explicit', () => {
    expect(money(1234.5)).toBe('R$ 1,234.50')
    expect(money(0)).toBe('R$ 0.00')
    expect(money(12, 'USD')).toBe('$12.00')
  })
  it('keeps dates in the historical source calendar', () => {
    expect(prettyDate('2018-10-17')).toBe('Oct 17, 2018')
    expect(dateOffset('2018-03-01', -1)).toBe('2018-02-28')
  })
  it('avoids percentage comparisons for missing or zero baselines', () => {
    expect(change(12, 10)).toBe(20)
    expect(change(0, 10)).toBe(-100)
    expect(change(12, 0)).toBeNull()
    expect(change(12, undefined)).toBeNull()
    expect(change(null, 12)).toBeNull()
  })
})
