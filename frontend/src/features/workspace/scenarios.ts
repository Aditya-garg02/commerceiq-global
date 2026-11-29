import type { DatasetInfo, Period } from '@/lib/api'

export type Reference = {
  units: number
  price: number | string | null
  discount: number | string | null
  cost: number | string | null
  refund: number | string | null
  returning_share: number | string | null
}
export type Baseline = {
  source: Pick<DatasetInfo, 'id' | 'name' | 'currency' | 'source' | 'provenance' | 'imported_at'>
  period: Period
  category: string | null
  categories?: string[]
  observed: { sales: number | null; refunds: number | null; freight_charged: number | null }
  reference: Reference
  notes: string[]
}

export const inputs = {
  price: { label: 'Selling price / unit', max: 1e12, step: 0.01, unit: 'money' },
  discount: { label: 'Discount', max: 100, step: 0.1, unit: '%' },
  demand: { label: 'Demand', max: 1e12, step: 1, unit: 'units' },
  cost: { label: 'Product cost / unit', max: 1e12, step: 0.01, unit: 'money' },
  shipping: { label: 'Shipping cost / unit', max: 1e12, step: 0.01, unit: 'money' },
  refund: { label: 'Refund share of sales', max: 100, step: 0.1, unit: '%' },
  marketing: { label: 'Marketing spend', max: 1e12, step: 1, unit: 'money' },
  fixed: { label: 'Fixed overhead', max: 1e12, step: 1, unit: 'money' },
  acquisition: { label: 'New-customer demand change', max: 1000, step: 1, unit: '%' },
  retention: { label: 'Returning-customer demand change', max: 1000, step: 1, unit: '%' },
  demand_band: { label: 'Downside / upside demand range', max: 100, step: 1, unit: '%' },
} as const

export type Input = keyof typeof inputs
export type Inputs = Record<Input, string>
export const defaults: Inputs = {
  price: '',
  discount: '',
  demand: '',
  cost: '',
  shipping: '0',
  refund: '',
  marketing: '0',
  fixed: '0',
  acquisition: '0',
  retention: '0',
  demand_band: '15',
}

export const metrics = {
  gross: 'Gross revenue',
  discounts: 'Discounts',
  refunds: 'Refunds',
  net: 'Net revenue',
  units: 'Units sold',
  product_cost: 'Product costs',
  gross_profit: 'Gross profit',
  gross_margin: 'Gross margin',
  shipping: 'Shipping costs',
  contribution: 'Contribution margin',
  contribution_unit: 'Contribution / unit',
  fixed: 'Fixed overhead',
  marketing: 'Marketing spend',
  operating_profit: 'Operating profit',
  break_even: 'Break-even quantity',
} as const

type Metric = keyof typeof metrics
export type Case = Record<Metric, number | null>
type Change = { amount: number | null; percent: number | null }
export type Result = {
  baseline: Case
  cases: { downside: Case; expected: Case; upside: Case }
  revenue_change: Change
  profit_change: Change
  marketing_roi: number | null
  sensitivity: { price_change: number; price: number | null; cells: (number | null)[] }[]
  demand_steps: number[]
}
export type SavedSummary = { id: string; name: string; period: Period; category: string | null }
export type Saved = {
  id: string
  name: string
  snapshot: {
    baseline: Baseline
    assumptions: Record<Input, string | number | null>
    result: Result
  }
}

export const inputKeys = Object.keys(inputs) as Input[]

export function minimum(key: Input) {
  return key === 'acquisition' || key === 'retention' ? -100 : 0
}

export function invalid(key: Input, value: string) {
  if (!value) return false
  const number = Number(value)
  return (
    !Number.isFinite(number) ||
    number < minimum(key) ||
    number > inputs[key].max ||
    (key === 'demand' && !Number.isInteger(number))
  )
}

export function assumptions(values: Inputs) {
  return Object.fromEntries(
    inputKeys.map((key) => {
      const value = values[key] || defaults[key]
      return [key, value && key === 'demand' ? Number(value) : value || null]
    }),
  )
}
