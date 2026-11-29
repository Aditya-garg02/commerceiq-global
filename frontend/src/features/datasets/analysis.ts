import { queryOptions } from '@tanstack/react-query'
import { filterQueryString, request, type Filters, type Period } from '@/lib/api'

export const views = {
  segmentation: 'Segmentation',
  cohorts: 'Cohort retention',
  forecasts: 'Forecast',
  statistics: 'Statistics',
  economics: 'Profit & marketing',
} as const
export type View = keyof typeof views

type Segment = {
  segment: string
  customers: number
  average_recency: number
  average_orders: number
  average_spend: number
  sales: number
}
type Cohort = {
  cohort: string
  cohort_size: number
  age: number
  buyers: number
  retention: number
}
type ForecastPoint = { month: string; sales: number }
type Statistic = {
  metric: string
  observations: number
  mean: number
  median: number
  p90: number
  standard_deviation: number | null
  minimum: number
  maximum: number
}
type Finance = {
  delivered_lines: number
  cost_coverage: number
  refunds: number | null
  discounts: number | null
  cost: number | null
  net_sales: number | null
  gross_profit: number | null
  gross_margin: number | null
}
type Marketing = { channel: string; orders: number; buyers: number; sales: number }
type Results = (
  | { view: 'segmentation'; rows: Segment[] }
  | { view: 'cohorts'; rows: Cohort[] }
  | {
      view: 'forecasts'
      history: ForecastPoint[]
      predictions: ForecastPoint[]
      backtest_mae: number | null
      backtest_periods: number
    }
  | { view: 'statistics'; rows: Statistic[] }
  | { view: 'economics'; financial: Finance | null; marketing: Marketing[] }
) & { currency: string; period: Period }

export function analysisQuery(view: View, filters: Filters) {
  return queryOptions({
    queryKey: ['dataset-analysis', view, filters],
    queryFn: ({ signal }) =>
      request<Results>('/api/analytics/' + view + '?' + filterQueryString(filters), signal),
    staleTime: 30_000,
  })
}
