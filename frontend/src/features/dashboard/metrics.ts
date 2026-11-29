import type { Metrics } from '@/lib/api'
import { money, count, fixed } from '@/lib/format'

export const metricDetails: Record<
  keyof Metrics,
  { label: string; description: string; format: (value: number, currency?: string) => string }
> = {
  sales: {
    label: 'Product sales value',
    description:
      'Sum of delivered line-item prices in the source currency. Freight and payment amounts are excluded.',
    format: money,
  },
  orders: {
    label: 'Total orders',
    description: 'Number of distinct orders in the selection, across all selected statuses.',
    format: count,
  },
  customers: {
    label: 'Unique customers',
    description:
      'Distinct permanent customer identifiers (customer_unique_id) across selected orders.',
    format: count,
  },
  aov: {
    label: 'Average order value',
    description:
      'Delivered product sales value divided by the number of delivered orders with matching items.',
    format: money,
  },
  units: {
    label: 'Units sold',
    description: 'Number of matching line items from delivered orders.',
    format: count,
  },
  repeat_rate: {
    label: 'Repeat customer rate',
    description:
      'Share of delivered-order customers with two or more delivered orders inside the selected period.',
    format: (value) => fixed(value) + '%',
  },
  review_score: {
    label: 'Average review score',
    description:
      'Mean of order-level review scores on a five-point scale. Each reviewed order has equal weight.',
    format: (value) => fixed(value) + ' / 5',
  },
  cancellation_rate: {
    label: 'Cancellation rate',
    description:
      'Canceled orders divided by all selected orders. Unavailable orders have a separate status.',
    format: (value) => fixed(value) + '%',
  },
  delivery_days: {
    label: 'Average delivery time',
    description:
      'Mean elapsed days from purchase to customer delivery for delivered orders with valid timestamps.',
    format: (value) => fixed(value) + ' days',
  },
  retention_rate: {
    label: 'Customer retention',
    description:
      'Share of buyers with delivered orders in the previous equal-length period who placed a delivered order in the selected period.',
    format: (value) => fixed(value) + '%',
  },
  new_buyers: {
    label: 'First-time buyers',
    description:
      'Distinct selected delivered-order buyers whose first observed delivered order in the dataset history was placed in this period or chart bucket.',
    format: count,
  },
  returning_buyers: {
    label: 'Returning buyers',
    description:
      'Distinct selected delivered-order buyers whose first observed delivered order was placed before this period or chart bucket.',
    format: count,
  },
  on_time_rate: {
    label: 'On-time delivery rate',
    description:
      'Share of measured delivered orders that arrived by the promised calendar date. Missing or invalid completion timestamps are excluded.',
    format: (value) => fixed(value) + '%',
  },
}
