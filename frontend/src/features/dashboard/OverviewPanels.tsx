import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  ChartNoAxesCombined,
  CircleDollarSign,
  Download,
  Maximize2,
  Package,
  UsersRound,
} from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { lazy, Suspense, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/dialog'
import type { Dashboard, FilterKey, TrendKey } from '@/lib/api'
import { money, change, count, fixed, shortMoney, words } from '@/lib/format'
import { bucketPeriods, describePeriod } from './buckets'
import { downloadDashboardCsv } from './exports'
import { metricDetails } from './metrics'

const TrendChart = lazy(() => import('./TrendChart'))
const keyCards = [
  { key: 'sales', title: 'Product sales value', icon: Banknote, footnote: 'Delivered items' },
  { key: 'orders', title: 'Total orders', icon: Package, footnote: 'Across selected statuses' },
  {
    key: 'customers',
    title: 'Unique customers',
    icon: UsersRound,
    footnote: 'By permanent customer ID',
  },
  {
    key: 'aov',
    title: 'Average order value',
    icon: CircleDollarSign,
    footnote: 'Per delivered order',
  },
] as const

export function Sparkline({ values }: { values: (number | null)[] }) {
  const measured = values.filter(
    (value): value is number => value != null && Number.isFinite(value),
  )
  if (!measured.length) return null
  const floor = Math.min(...measured)
  const span = Math.max(1, Math.max(...measured) - floor)
  const points = values.map((value, index) =>
    value == null || !Number.isFinite(value)
      ? null
      : {
          x: 2 + (96 * index) / Math.max(1, values.length - 1),
          y: 29 - (24 * (value - floor)) / span,
        },
  )
  const path = points
    .map((point, i) => (point ? (points[i - 1] ? 'L' : 'M') + point.x + ' ' + point.y : ''))
    .join(' ')
  const last = points.filter(Boolean).at(-1)
  return (
    <span className="sparkline" aria-hidden="true">
      <svg viewBox="0 0 100 34" preserveAspectRatio="none">
        <path d="M2 32H98" stroke="currentColor" strokeOpacity={0.15} fill="none" />
        <path
          d={path}
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
          vectorEffect="non-scaling-stroke"
        />
        {last && <circle cx={last.x} cy={last.y} r={2} fill="currentColor" />}
      </svg>
    </span>
  )
}

export function KPIs({ data, onSelect }: { data: Dashboard; onSelect: (key: TrendKey) => void }) {
  const reduced = useReducedMotion()
  return (
    <div className="kpi-grid">
      {keyCards.map(({ key, title, icon: Icon, footnote }, index) => {
        const value = data.current[key]
        const previous = data.previous?.[key]
        const display = value == null ? '—' : metricDetails[key].format(value, data.currency)
        return (
          <motion.button
            type="button"
            key={key}
            className={'panel kpi-card kpi-card-' + key}
            initial={reduced ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.04, duration: 0.23 }}
            title={metricDetails[key].description}
            onClick={() => onSelect(key)}
          >
            <span className="kpi-head">
              <span className={'kpi-icon kpi-' + key}>
                <Icon size={17} />
              </span>
              <span className="kpi-name">{title}</span>
              <ArrowUpRight className="kpi-action" size={15} />
            </span>
            <span className={display.length > 16 ? 'kpi-value kpi-value-long' : 'kpi-value'}>
              {display}
            </span>
            <span className="kpi-foot">
              <MetricComparison
                metric={key}
                currency={data.currency}
                current={value}
                previous={previous}
                fallback={footnote}
              />
              <Sparkline values={data.trend.slice(-15).map((point) => point[key])} />
            </span>
          </motion.button>
        )
      })}
    </div>
  )
}

export function MetricComparison({
  metric,
  current,
  previous,
  fallback,
  currency,
}: {
  metric: TrendKey
  current: number | null
  previous?: number | null
  fallback: string
  currency?: string
}) {
  if (previous == null) return <span>{fallback}</span>
  const delta = change(current, previous)
  const Delta = delta != null && delta < 0 ? ArrowDownRight : ArrowUpRight
  const decreaseIsBetter = metric === 'cancellation_rate' || metric === 'delivery_days'
  const status =
    delta == null || delta === 0 ? '' : delta < 0 === decreaseIsBetter ? 'delta-up' : 'delta-down'
  return (
    <span className="metric-comparison">
      <span>Prior period · {metricDetails[metric].format(previous, currency)}</span>
      {delta != null && (
        <span className={status} aria-label={fixed(delta) + ' percent change'}>
          {delta !== 0 && <Delta size={12} />}
          {delta > 0 ? '+' : ''}
          {fixed(delta)}%
        </span>
      )}
    </span>
  )
}

const trendTabs: { key: TrendKey; label: string }[] = [
  { key: 'sales', label: 'Sales' },
  { key: 'orders', label: 'Orders' },
  { key: 'customers', label: 'Customers' },
  { key: 'aov', label: 'Order value' },
]

export function TrendPanel({
  data,
  metric,
  onSelect,
  inspect,
  setInspect,
  onDownload,
}: {
  data: Dashboard
  metric: TrendKey
  onSelect: (metric: TrendKey) => void
  inspect: boolean
  setInspect: (open: boolean) => void
  onDownload: () => void
}) {
  const title = metric === 'sales' ? 'Sales over time' : metricDetails[metric].label + ' over time'
  const [showTable, setShowTable] = useState(false)
  const [compare, setCompare] = useState(true)
  const canCompare = data.comparison_trend != null && metric !== 'retention_rate'
  const showComparison = compare && canCompare
  const hasPoints =
    data.trend.some((point) => point[metric] != null) ||
    (showComparison && data.comparison_trend?.some((point) => point[metric] != null))
  const primary = trendTabs.some(({ key }) => key === metric)
  const rangeNote = data.bucket === 'day' ? 'Daily' : words(data.bucket) + 'ly'
  const renderChart = () =>
    hasPoints && (data.current.orders > 0 || (showComparison && !!data.previous?.orders)) ? (
      <Suspense
        fallback={
          <div className="skeleton trend-canvas" role="status" aria-label="Loading chart" />
        }
      >
        <TrendChart data={data} metric={metric} compare={showComparison} />
      </Suspense>
    ) : (
      <div className="chart-empty">
        <ChartNoAxesCombined size={22} />
        <p>
          {data.current.orders
            ? 'No measured values for this metric in the selected dates.'
            : 'No orders match the selected filters.'}
        </p>
      </div>
    )
  const formatValue = (value?: number | null) =>
    value == null ? '—' : metricDetails[metric].format(value, data.currency)

  return (
    <section className="panel trend-panel" aria-label="Trend analysis" id="dashboard-trend">
      <header className="panel-header">
        <div>
          <h2>{title}</h2>
          <p>{rangeNote} view · By purchase date</p>
        </div>
        <Button
          size="icon"
          variant="ghost"
          aria-label="Inspect trend chart"
          title="Inspect chart"
          onClick={() => setInspect(true)}
        >
          <Maximize2 size={17} />
        </Button>
      </header>
      <div className="trend-toolbar">
        <div className="trend-pickers">
          <div className="segmented" role="group" aria-label="Trend metric">
            {trendTabs.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                aria-pressed={key === metric}
                onClick={() => onSelect(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <select
            className="metric-select"
            aria-label="Other trend metrics"
            value={primary ? '' : metric}
            onChange={(event) => {
              if (event.target.value) onSelect(event.target.value as TrendKey)
            }}
          >
            <option value="" disabled>
              More metrics
            </option>
            {Object.entries(metricDetails)
              .filter(([key]) => !trendTabs.some((tab) => tab.key === key))
              .map(([key, info]) => (
                <option key={key} value={key}>
                  {info.label}
                </option>
              ))}
          </select>
        </div>
        {canCompare && (
          <label className="compare-toggle">
            <input
              type="checkbox"
              checked={compare}
              onChange={(event) => setCompare(event.target.checked)}
            />
            Compare with prior period
          </label>
        )}
      </div>
      {showComparison && data.comparison && (
        <div className="comparison-legend" aria-label="Chart legend">
          <span>
            <i /> Selected period
          </span>
          <span>
            <i /> Prior period · {describePeriod(data.comparison)}
          </span>
        </div>
      )}
      {renderChart()}
      <Modal
        open={inspect}
        onOpenChange={setInspect}
        title={title}
        description={metricDetails[metric].description}
        className="wide-dialog"
      >
        <div className="inspect-summary">
          <strong>{formatValue(data.current[metric])}</strong>
          {data.comparison && data.previous?.[metric] != null && (
            <span>
              Prior period · {formatValue(data.previous[metric])} ·{' '}
              {describePeriod(data.comparison)}
            </span>
          )}
          {metric === 'retention_rate' && data.current.prior_buyers != null && (
            <span>
              {count(data.current.retained_buyers ?? 0)} returning from{' '}
              {count(data.current.prior_buyers)} prior buyers
            </span>
          )}
        </div>
        <div className="inspect-controls">
          <Button size="small" aria-pressed={showTable} onClick={() => setShowTable(!showTable)}>
            {showTable ? 'Show chart' : 'Show data table'}
          </Button>
          <Button
            size="small"
            onClick={() => {
              downloadDashboardCsv(data, 'trend')
              onDownload()
            }}
          >
            <Download size={15} /> Download trend CSV
          </Button>
        </div>
        {showTable ? (
          <div className="data-scroller">
            <table>
              <thead>
                <tr>
                  <th scope="col">Selected bucket dates</th>
                  <th scope="col">{metricDetails[metric].label}</th>
                  {showComparison && (
                    <>
                      <th scope="col">Prior bucket dates</th>
                      <th scope="col">Prior value</th>
                      <th scope="col">Change</th>
                    </>
                  )}
                  {metric === 'retention_rate' && (
                    <>
                      <th scope="col">Prior buyers</th>
                      <th scope="col">Retained buyers</th>
                    </>
                  )}
                  {metric === 'on_time_rate' && (
                    <>
                      <th scope="col">On time</th>
                      <th scope="col">Late</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {data.trend.map((point, index) => {
                  const windows = bucketPeriods(data, point.date)
                  const priorValue = data.comparison_trend?.[index]?.[metric]
                  const delta = change(point[metric], priorValue)
                  return (
                    <tr key={point.date}>
                      <td>{describePeriod(windows.current)}</td>
                      <td>{formatValue(point[metric])}</td>
                      {showComparison && windows.previous && (
                        <>
                          <td>{describePeriod(windows.previous)}</td>
                          <td>{formatValue(priorValue)}</td>
                          <td>
                            {delta == null ? '—' : (delta > 0 ? '+' : '') + fixed(delta) + '%'}
                          </td>
                        </>
                      )}
                      {metric === 'retention_rate' && (
                        <>
                          <td>{point.prior_buyers ?? '—'}</td>
                          <td>{point.retained_buyers ?? '—'}</td>
                        </>
                      )}
                      {metric === 'on_time_rate' && (
                        <>
                          <td>{count(point.on_time_deliveries)}</td>
                          <td>{count(point.late_deliveries)}</td>
                        </>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          renderChart()
        )}
      </Modal>
    </section>
  )
}

export function CategoriesPanel({
  data,
  onFilter,
}: {
  data: Dashboard
  onFilter: (key: FilterKey, value: string) => void
}) {
  const top = data.categories.slice(0, 6)
  return (
    <section className="panel categories-panel" id="dashboard-categories">
      <header className="panel-header">
        <div>
          <h2>Top categories</h2>
          <p>By delivered product sales</p>
        </div>
        <span className="panel-mark">
          <Package size={17} />
        </span>
      </header>
      <div className="rank-list">
        {top.map(({ key, label, sales }, index) => (
          <button
            key={key}
            type="button"
            className="rank"
            onClick={() => onFilter('category', key)}
            title={words(label) + ' · ' + money(sales, data.currency)}
            aria-label={'Filter by category ' + words(label)}
          >
            <span className="rank-index">{String(index + 1).padStart(2, '0')}</span>
            <span className="rank-body">
              <span className="rank-label">
                <strong>{words(label)}</strong>
                <span>{shortMoney(sales, data.currency)}</span>
              </span>
              <span className="rank-track">
                <span
                  style={{ width: (top[0].sales > 0 ? (sales * 100) / top[0].sales : 0) + '%' }}
                />
              </span>
            </span>
          </button>
        ))}
        {!top.length && <p className="subtle">No delivered product sales in this selection.</p>}
      </div>
    </section>
  )
}

export function SecondaryMetrics({
  data,
  onSelect,
}: {
  data: Dashboard
  onSelect: (key: TrendKey) => void
}) {
  return (
    <section className="panel secondary-panel" aria-label="Supporting performance metrics">
      <header className="panel-header">
        <div>
          <h2>Supporting metrics</h2>
          <p>Select a metric to inspect its definition and trend.</p>
        </div>
      </header>
      <div className="secondary-grid">
        {(
          [
            'units',
            'repeat_rate',
            'retention_rate',
            'review_score',
            'cancellation_rate',
            'delivery_days',
          ] as const
        ).map((key) => {
          const { label, format, description } = metricDetails[key]
          const amount = data.current[key]
          const previous = data.previous?.[key]
          return (
            <button
              type="button"
              key={key}
              className="secondary-metric"
              title={description}
              onClick={() => onSelect(key)}
              aria-label={'Inspect ' + label.toLowerCase() + ' metric'}
            >
              <span>{label}</span>
              <strong>{amount == null ? '—' : format(amount, data.currency)}</strong>
              <span className="metric-supplement">
                <MetricComparison
                  metric={key}
                  current={amount}
                  previous={previous}
                  fallback={
                    key === 'retention_rate' && amount == null
                      ? 'Requires a prior period with delivered buyers.'
                      : description
                  }
                />
                <Sparkline values={data.trend.slice(-15).map((point) => point[key])} />
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

export function OrderMix({
  data,
  onFilter,
}: {
  data: Dashboard
  onFilter: (key: FilterKey, value: string) => void
}) {
  return (
    <section className="panel mix-panel" id="dashboard-order-status">
      <header className="panel-header">
        <div>
          <h2>Order status</h2>
          <p>{count(data.current.orders)} orders in this selection</p>
        </div>
      </header>
      {!!data.statuses.length && (
        <div className="status-track" aria-hidden="true">
          {data.statuses.map(({ status, orders }) => (
            <span key={status} className={'status-' + status} style={{ flex: orders }} />
          ))}
        </div>
      )}
      <div className="status-list">
        {data.statuses.map(({ status, orders }) => (
          <button
            key={status}
            type="button"
            onClick={() => onFilter('status', status)}
            aria-label={'Filter by order status ' + status}
          >
            <span>
              <i className={'status-' + status} />
              {words(status)}
            </span>
            <strong>{count(orders)}</strong>
          </button>
        ))}
        {!data.statuses.length && <p className="subtle">No orders in this selection.</p>}
      </div>
    </section>
  )
}
