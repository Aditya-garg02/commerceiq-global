const number = new Intl.NumberFormat('en-US')
const decimal = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
const dateLong = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
})
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 })
const currencies = new Map<string, Intl.NumberFormat>()
function formatMoney(value: number, currency: string, short: boolean) {
  const key = currency + (short ? '-short' : '')
  let formatter = currencies.get(key)
  if (!formatter) {
    formatter = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      ...(short ? { notation: 'compact', maximumFractionDigits: 2 } : {}),
    })
    currencies.set(key, formatter)
  }
  return formatter.format(value).replace(/^R\$\s*/, 'R$ ')
}
export const count = (value: number) => number.format(value)
export const fixed = (value: number) => decimal.format(value)
export const money = (value: number, currency = 'BRL') => formatMoney(value, currency, false)
export const shortMoney = (value: number, currency = 'BRL') => formatMoney(value, currency, true)
export const shortCount = (value: number) => compact.format(value)
export function prettyDate(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Invalid date' : dateLong.format(date)
}
export const words = (value: string) =>
  value.replaceAll('_', ' ').replace(/^\w/, (letter) => letter.toUpperCase())

export function dateOffset(date: string, days: number) {
  const result = new Date(date)
  result.setUTCDate(result.getUTCDate() + days)
  return result.toISOString().slice(0, 10)
}

export function change(current: number | null, previous: number | null | undefined) {
  if (current === null || previous == null || previous === 0) return null
  return ((current - previous) / previous) * 100
}

export function laterDate(first: string, second: string) {
  return first > second ? first : second
}

export function lastYearStart(end: string) {
  const date = new Date(end)
  const year = date.getUTCFullYear() - 1
  const month = date.getUTCMonth()
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const anniversary = new Date(Date.UTC(year, month, Math.min(date.getUTCDate(), days)))
  return dateOffset(anniversary.toISOString().slice(0, 10), 1)
}
