import type { Dashboard, Period } from '@/lib/api'
import { dateOffset, prettyDate } from '@/lib/format'

export function bucketPeriods(
  data: Pick<Dashboard, 'bucket' | 'period' | 'comparison'>,
  date: string,
) {
  const nextMonth = new Date(date)
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1)
  const naturalEnd =
    data.bucket === 'month'
      ? dateOffset(nextMonth.toISOString().slice(0, 10), -1)
      : dateOffset(date, data.bucket === 'week' ? 6 : 0)
  const current = {
    start: date > data.period.start ? date : data.period.start,
    end: naturalEnd < data.period.end ? naturalEnd : data.period.end,
  }
  if (!data.comparison) return { current, previous: null }
  const offset = (Date.parse(data.comparison.start) - Date.parse(data.period.start)) / 86_400_000
  return {
    current,
    previous: { start: dateOffset(current.start, offset), end: dateOffset(current.end, offset) },
  }
}

export function describePeriod(period: Period) {
  return period.start === period.end
    ? prettyDate(period.start)
    : prettyDate(period.start) + ' – ' + prettyDate(period.end)
}
