import { describe, expect, it } from 'vitest'
import { bucketPeriods } from './buckets'

describe('dashboard comparison buckets', () => {
  it('clips partial weeks and aligns the prior window by elapsed days', () => {
    expect(
      bucketPeriods(
        {
          bucket: 'week',
          period: { start: '2018-07-20', end: '2018-10-17' },
          comparison: { start: '2018-04-21', end: '2018-07-19' },
        },
        '2018-07-16',
      ),
    ).toEqual({
      current: { start: '2018-07-20', end: '2018-07-22' },
      previous: { start: '2018-04-21', end: '2018-04-23' },
    })
  })

  it('uses leap month boundaries and leaves an unavailable comparison empty', () => {
    expect(
      bucketPeriods(
        {
          bucket: 'month',
          period: { start: '2020-02-11', end: '2020-05-30' },
          comparison: null,
        },
        '2020-02-01',
      ),
    ).toEqual({
      current: { start: '2020-02-11', end: '2020-02-29' },
      previous: null,
    })
  })
})
