import type { Dashboard } from '@/lib/api'
import { money, change, count, fixed, words } from '@/lib/format'

export function deriveInsights(data: Dashboard) {
  const { categories, current, comparison, previous } = data
  const insights: { title: string; context: string; action: string; section: string }[] = []
  const growth = change(current.sales, previous?.sales)
  if (comparison && previous && growth !== null && Math.abs(growth) >= 5) {
    insights.push({
      title: 'Period-over-period sales',
      section: 'dashboard-trend',
      context:
        money(current.sales, data.currency) +
        ' in delivered product sales vs. ' +
        money(previous.sales, data.currency) +
        ' in the prior equal-length period (' +
        (growth > 0 ? '+' : '') +
        fixed(growth) +
        '%).',
      action:
        'Compare the leading categories in both periods to see which contributed to the difference.',
    })
  }
  const leading = categories[0]
  if (leading && current.sales > 0) {
    insights.push({
      title: words(leading.label) + ' leads product sales',
      section: 'dashboard-categories',
      context:
        money(leading.sales, data.currency) +
        ' in delivered product sales, or ' +
        fixed((leading.sales * 100) / current.sales) +
        '% of the selected total.',
      action: 'Select this category in the dashboard to examine its sales trend and top products.',
    })
  }
  const canceled = data.statuses.find(({ status }) => status === 'canceled')
  if (canceled && current.cancellation_rate != null) {
    insights.push({
      title: 'Order cancellations',
      section: 'dashboard-order-status',
      context:
        count(canceled.orders) +
        ' canceled orders out of ' +
        count(current.orders) +
        ' in the selection (' +
        fixed(current.cancellation_rate) +
        '%).',
      action:
        'Compare cancellation rates by state or category before investigating operational causes.',
    })
  }
  const acquisitionGrowth = change(current.new_buyers, previous?.new_buyers)
  if (previous && acquisitionGrowth != null && Math.abs(acquisitionGrowth) >= 10) {
    insights.push({
      title: 'First-time buyer activity',
      context:
        count(current.new_buyers) +
        ' first-time buyers vs. ' +
        count(previous.new_buyers) +
        ' in the prior period (' +
        (acquisitionGrowth > 0 ? '+' : '') +
        fixed(acquisitionGrowth) +
        '%).',
      action:
        'Compare first-time and returning buyers to see how the mix of active buyers changed.',
      section: 'customer-delivery',
    })
  }
  if (comparison && current.prior_buyers && current.retention_rate != null) {
    insights.push({
      title: 'Buyers returning from the prior period',
      context:
        count(current.retained_buyers ?? 0) +
        ' of ' +
        count(current.prior_buyers) +
        ' prior-period delivered buyers also bought in the selection (' +
        fixed(current.retention_rate) +
        '%).',
      action:
        'Inspect the bucket-level buyer counts before comparing retention across states or categories.',
      section: 'customer-delivery',
    })
  }
  if (current.on_time_rate != null && current.late_deliveries > 0) {
    insights.push({
      title: 'Late deliveries',
      context:
        count(current.late_deliveries) +
        ' of ' +
        count(current.late_deliveries + current.on_time_deliveries) +
        ' measured deliveries arrived after the promised day (' +
        fixed(100 - current.on_time_rate) +
        '%).',
      action:
        'Compare delivery trends by customer state to see where late deliveries are concentrated.',
      section: 'customer-delivery',
    })
  }
  return insights
}
