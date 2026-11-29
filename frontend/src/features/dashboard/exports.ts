import type { Dashboard } from '@/lib/api'
import { change } from '@/lib/format'
import { bucketPeriods } from './buckets'

export const exportChoices = {
  trend: 'Trend and period comparison',
  categories: 'Category sales',
  states: 'Sales by state',
  statuses: 'Order status',
  products: 'Top-selling products',
} as const

type ExportKind = keyof typeof exportChoices
type Cell = string | number | null | undefined
const decimal = (value?: number | null) => (value == null ? undefined : value.toFixed(2))

function csvCell(value: Cell) {
  if (value == null) return ''
  if (typeof value === 'number') return String(value)
  const looksLikeFormula = /^[=+@\-\t\r]/.test(value) && !/^-\d+(\.\d+)?$/.test(value)
  const safe = looksLikeFormula ? "'" + value : value
  return /[",\r\n]/.test(safe) ? '"' + safe.replaceAll('"', '""') + '"' : safe
}

const trendHeader = [
  'bucket_start',
  'product_sales_brl',
  'orders',
  'unique_customers',
  'average_order_value_brl',
  'units_sold',
  'repeat_customer_rate_pct',
  'review_score',
  'cancellation_rate_pct',
  'delivery_days',
  'first_time_buyers',
  'returning_buyers',
  'on_time_deliveries',
  'late_deliveries',
  'on_time_rate_pct',
  'prior_buyers',
  'retained_buyers',
  'retention_rate_pct',
  'selected_bucket_start',
  'selected_bucket_end',
  'prior_bucket_start',
  'prior_bucket_end',
  'prior_product_sales_brl',
  'product_sales_change_pct',
]

function exportRows(data: Dashboard, kind: ExportKind): Cell[][] {
  switch (kind) {
    case 'categories':
      return [
        ['category', 'category_name', 'product_sales_brl', 'units_sold'],
        ...data.categories.map(({ key, label, sales, units }) => [
          key,
          label,
          decimal(sales),
          units,
        ]),
      ]
    case 'states':
      return [
        ['state', 'product_sales_brl', 'delivered_orders', 'share_of_sales_pct'],
        ...data.states.map(({ state, sales, orders }) => [
          state,
          decimal(sales),
          orders,
          data.current.sales > 0 ? decimal((sales * 100) / data.current.sales) : null,
        ]),
      ]
    case 'statuses':
      return [['status', 'orders'], ...data.statuses.map(({ status, orders }) => [status, orders])]
    case 'products':
      return [
        ['product_id', 'category', 'product_sales_brl', 'units_sold'],
        ...data.products.map(({ id, category, sales, units }) => [
          id,
          category,
          decimal(sales),
          units,
        ]),
      ]
    case 'trend':
      return [
        trendHeader,
        ...data.trend.map((point, index) => {
          const { current, previous } = bucketPeriods(data, point.date)
          const priorSales = data.comparison_trend?.[index]?.sales
          return [
            point.date,
            decimal(point.sales),
            point.orders,
            point.customers,
            decimal(point.aov),
            point.units,
            decimal(point.repeat_rate),
            decimal(point.review_score),
            decimal(point.cancellation_rate),
            decimal(point.delivery_days),
            point.new_buyers,
            point.returning_buyers,
            point.on_time_deliveries,
            point.late_deliveries,
            decimal(point.on_time_rate),
            point.prior_buyers,
            point.retained_buyers,
            decimal(point.retention_rate),
            current.start,
            current.end,
            previous?.start,
            previous?.end,
            decimal(priorSales),
            decimal(change(point.sales, priorSales)),
          ]
        }),
      ]
  }
}

export function downloadDashboardCsv(data: Dashboard, kind: ExportKind) {
  const [header, ...records] = exportRows(data, kind)
  const labels = header.map((cell) =>
    String(cell).replace(/_brl$/, '_' + data.currency.toLowerCase()),
  )
  const tagging = data.dataset !== 'olist'
  if (tagging) labels.push('dataset_id', 'data_provenance', 'currency')
  const rows = [
    labels,
    ...records.map((row) =>
      tagging ? [...row, data.dataset, data.provenance, data.currency] : row,
    ),
  ]
  const lines = rows.map((row) => row.map(csvCell).join(','))
  const href = URL.createObjectURL(
    new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' }),
  )
  const link = document.createElement('a')
  link.href = href
  link.download =
    [
      'commerceiq',
      ...(tagging ? [data.dataset, data.provenance] : []),
      kind,
      data.period.start,
      'to',
      data.period.end,
    ].join('-') + '.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(href), 1000)
}
