import { useQuery } from '@tanstack/react-query'
import { lazy, Suspense, useState } from 'react'
import { useParams } from 'react-router-dom'
import { PageState } from '@/components/PageState'
import { Button } from '@/components/ui/button'
import { Composition } from '@/features/workspace/Composition'
import { MetricStrip } from '@/features/workspace/GlobalPanels'
import { Retention, type Cohort, type CohortCell } from '@/features/workspace/Retention'
import { LoadState, useWorkspace, WorkspaceHeading } from '@/features/workspace/selection'
import { ValueProjection } from '@/features/workspace/ValueProjection'
import {
  cash,
  day,
  detail,
  numeric,
  percent,
  shortId,
  WorkspaceTable,
  type Column,
  type Row,
} from '@/features/workspace/table'
import { filterQueryString, request, type DatasetInfo, type Filters, type Period } from '@/lib/api'
import { count, prettyDate, shortMoney } from '@/lib/format'
import { Activity, CalendarClock, CircleDollarSign, Repeat2, UserPlus, Users } from 'lucide-react'
import { segmentTone } from '@/features/workspace/segmentPalette'

const Plot = lazy(() => import('@/features/workspace/Plot'))
const Scatter = lazy(() => import('@/features/workspace/CustomerScatter'))
const titles = {
  overview: [
    'Customer overview',
    'Follow acquisition, repeat purchases, customer spending, and purchase intervals.',
  ],
  value: [
    'Customer value',
    'Rank buyers by observed spending and review their purchase frequency.',
  ],
  segments: [
    'RFM segmentation',
    'Compare buyers by purchase recency, frequency, and monetary value.',
  ],
  risk: [
    'Inactivity monitoring',
    'Use time since the last observed order to prioritize customer follow-up.',
  ],
  retention: [
    'Cohort retention',
    'Follow buyer activity and product sales from each first purchase period.',
  ],
} as const
type View = keyof typeof titles
type Detail = {
  rows: Row[]
  total: number
  segments: Row[]
  activity: Row[]
  scatter: { recency: number; frequency: number; monetary: number; segment: string }[]
}
type Overview = {
  summary: Row
  regions: Row[]
  acquisition: { date: string; customers: number }[]
  intervals: { band: number; intervals: number }[]
}
type CohortData = { cohorts: Cohort[]; cells: CohortCell[]; grain: 'week' | 'month' }
type Result = Partial<Detail & Overview & CohortData> & { period: Period; inactive_days: number }
const bands = [
  'Under 1 day',
  '1–6 days',
  '7–13 days',
  '14–29 days',
  '30–59 days',
  '60–89 days',
  '90 days or more',
]
const actions: Record<string, string> = {
  Champions: 'Explore early access or a premium assortment.',
  'Loyal customers': 'Test loyalty rewards and relevant add-ons.',
  'Potential loyalists': 'Encourage a third purchase with relevant products.',
  'New customers': 'Send onboarding and product education.',
  'Promising customers': 'Test a follow-up based on their first purchase.',
  'Customers needing attention': 'Review purchase context before offering an incentive.',
  'At risk': 'Test a targeted re-engagement message.',
  Inactive: 'Review contact preferences and test a limited win-back campaign.',
}
const col = (key: string, label: string, format?: Column['format']): Column => ({
  key,
  label,
  format,
})

export default function Customers() {
  const { view } = useParams()
  const current = view && Object.hasOwn(titles, view) ? (view as View) : 'overview'
  const { dataset, filters, update } = useWorkspace()
  const scope = filterQueryString(filters).toString()

  return (
    <div className="page customer-page">
      <WorkspaceHeading
        title={titles[current][0]}
        description={titles[current][1]}
        dataset={dataset.data}
        filters={filters}
        update={update}
      />
      <LoadState query={dataset} title="Dataset unavailable">
        {dataset.data?.ready ? (
          <CustomerView
            key={current + scope}
            view={current}
            dataset={dataset.data}
            filters={filters}
          />
        ) : (
          <PageState title="This dataset is awaiting records" />
        )}
      </LoadState>
    </div>
  )
}

function CustomerView({
  view,
  dataset,
  filters,
}: {
  view: View
  dataset: DatasetInfo
  filters: Filters
}) {
  const [grain, setGrain] = useState<'week' | 'month'>('month')
  const [threshold, setThreshold] = useState(90)
  const [draftThreshold, setDraftThreshold] = useState('90')
  const [buyer, setBuyer] = useState('')
  const [draftBuyer, setDraftBuyer] = useState('')
  const [sort, setSort] = useState('value')
  const [page, setPage] = useState(1)
  const detailView = view === 'segments' || view === 'value' || view === 'risk'
  const params = filterQueryString(filters)
  if (view === 'retention') params.set('grain', grain)
  if (detailView) {
    params.set('page', String(page))
    params.set('sort', sort)
    params.set('inactive_days', String(threshold))
    if (buyer) params.set('buyer', buyer)
  }
  const query = useQuery({
    queryKey: ['customer-workspace', view, params.toString()],
    queryFn: ({ signal }) => request<Result>('/api/customer/' + view + '?' + params, signal),
    staleTime: 30_000,
  })
  const data = query.data
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / 25))
  const pageControl =
    pages > 1 ? (
      <div className="customer-pager">
        <span className="subtle">
          Page {count(page)} of {count(pages)} · {count(data?.total ?? 0)} buyers
        </span>
        <Button size="small" disabled={page === 1} onClick={() => setPage(page - 1)}>
          Previous
        </Button>
        <Button size="small" disabled={page >= pages} onClick={() => setPage(page + 1)}>
          Next
        </Button>
      </div>
    ) : undefined

  return (
    <>
      {view === 'retention' && (
        <div className="workspace-controls">
          <label className="form-field">
            Acquisition interval
            <select
              value={grain}
              onChange={(event) => setGrain(event.target.value as typeof grain)}
            >
              <option value="month">Monthly</option>
              <option value="week">Weekly</option>
            </select>
          </label>
        </div>
      )}
      {detailView && (
        <form
          className="workspace-controls"
          onSubmit={(event) => {
            event.preventDefault()
            setPage(1)
            setBuyer(draftBuyer.toLowerCase())
            if (view === 'risk') setThreshold(Number(draftThreshold))
          }}
        >
          {view === 'risk' && (
            <label className="form-field">
              Inactivity threshold (days)
              <input
                type="number"
                required
                min={7}
                max={730}
                value={draftThreshold}
                onChange={(event) => setDraftThreshold(event.target.value)}
              />
            </label>
          )}
          <label className="form-field">
            Buyer ID prefix
            <input
              value={draftBuyer}
              placeholder="First 2 or more characters"
              maxLength={32}
              pattern="[a-fA-F0-9]{2,32}"
              onChange={(event) => setDraftBuyer(event.target.value.trim())}
            />
          </label>
          <label className="form-field">
            Rank by
            <select
              value={sort}
              onChange={(event) => {
                setSort(event.target.value)
                setPage(1)
              }}
            >
              <option value="value">Highest observed value</option>
              <option value="frequency">Most orders</option>
              <option value="recency">Longest since last order</option>
            </select>
          </label>
          <Button type="submit" variant="default">
            Apply customer filters
          </Button>
        </form>
      )}
      <LoadState query={query} title="Customer analysis unavailable">
        {data && (
          <div className="workspace-results">
            <p className="subtle customer-period">
              {prettyDate(data.period.start)} – {prettyDate(data.period.end)} · {dataset.currency}
            </p>
            {view === 'overview' && data.summary && (
              <OverviewView data={data as Result & Overview} dataset={dataset} />
            )}
            {view === 'retention' && (
              <Retention
                key={grain}
                cohorts={data.cohorts ?? []}
                cells={data.cells ?? []}
                grain={grain}
                dataset={dataset}
                period={data.period}
              />
            )}
            {detailView && (
              <BuyerView view={view} data={data} dataset={dataset} pager={pageControl} />
            )}
            {view === 'value' && <ValueProjection dataset={dataset} filters={filters} />}
          </div>
        )}
      </LoadState>
    </>
  )
}

function OverviewView({ data, dataset }: { data: Result & Overview; dataset: DatasetInfo }) {
  const amount = cash(dataset.currency)
  const metrics = [
    { label: 'Delivered buyers', value: numeric(data.summary.customers), icon: Users },
    {
      label: 'New buyers',
      value: numeric(data.summary.first_time),
      icon: UserPlus,
      values: data.acquisition.slice(-12).map(({ customers }) => customers),
    },
    { label: 'Returning buyers', value: numeric(data.summary.returning), icon: Repeat2 },
    { label: 'Repeat buyer rate', value: percent(data.summary.repeat_rate), icon: Activity },
    { label: 'Orders per buyer', value: detail(data.summary.average_orders), icon: CalendarClock },
    {
      label: 'Average buyer spend',
      value: amount(data.summary.average_spend),
      icon: CircleDollarSign,
    },
  ]
  const intervals = bands.map((label, band) => ({
    label,
    intervals: data.intervals.find((entry) => entry.band === band)?.intervals ?? 0,
  }))
  return (
    <>
      <MetricStrip metrics={metrics} />
      <div className="customer-feature-grid">
        <section className="panel">
          <header className="panel-header">
            <div>
              <h2>Buyer acquisition</h2>
              <p>First observed delivered purchase dates among buyers with a matching order.</p>
            </div>
          </header>
          <Suspense fallback={null}>
            <Plot
              title="Buyer acquisition over time"
              labels={data.acquisition.map(({ date }) => prettyDate(date))}
              traces={[
                { label: 'New buyers', values: data.acquisition.map(({ customers }) => customers) },
              ]}
            />
          </Suspense>
        </section>
        <Composition
          title="New and returning buyers"
          hint="Buyer mix across the selected dates"
          slices={[
            { key: 'new', label: 'New buyers', value: Number(data.summary.first_time ?? 0) },
            {
              key: 'returning',
              label: 'Returning buyers',
              value: Number(data.summary.returning ?? 0),
            },
          ]}
          format={numeric}
        />
      </div>
      <section className="panel">
        <header className="panel-header">
          <div>
            <h2>Time between purchases</h2>
            <p>Frequency of observed intervals between consecutive delivered orders.</p>
          </div>
        </header>
        <Suspense fallback={<div className="skeleton compact-plot-skeleton" />}>
          <Plot
            compact
            title="Order interval distribution"
            labels={intervals.map(({ label }) => label)}
            traces={[
              {
                label: 'Order intervals',
                values: intervals.map(({ intervals }) => intervals),
                type: 'bar',
              },
            ]}
          />
        </Suspense>
      </section>
      <div className="customer-analysis-grid">
        <WorkspaceTable
          title="Purchase intervals"
          note="Elapsed time between consecutive matching delivered orders from the same buyer."
          rows={intervals}
          dataset={dataset}
          period={data.period}
          columns={[col('label', 'Elapsed time'), col('intervals', 'Order intervals', numeric)]}
        />
        <WorkspaceTable
          title="Buyer geography"
          note="Each buyer is assigned to the state of their most recent matching order."
          rows={data.regions}
          dataset={dataset}
          period={data.period}
          columns={[
            col('state', 'State', (state) => (state === '--' ? 'Unreported' : state)),
            col('customers', 'Buyers', numeric),
            col('orders', 'Orders', numeric),
            col('sales', 'Product sales', amount),
          ]}
        />
      </div>
    </>
  )
}

function BuyerView({
  view,
  data,
  dataset,
  pager,
}: {
  view: View
  data: Result
  dataset: DatasetInfo
  pager?: React.ReactNode
}) {
  const amount = cash(dataset.currency)
  const columns = [
    col('customer', 'Buyer ID', shortId),
    col('first_order', 'First matching order', day),
    col('last_order', 'Last matching order', day),
    col('recency', 'Days since last order', numeric),
    col('frequency', 'Orders', numeric),
    col('monetary', 'Observed value', amount),
  ]
  if (view === 'value') columns.splice(0, 0, col('value_rank', 'Value rank', numeric))
  if (view === 'value')
    columns.push(
      col('average_order', 'Order value', amount),
      col('average_gap', 'Mean order interval (days)', detail),
    )
  if (view === 'risk') columns.push(col('activity', 'Inactivity band'))
  if (view === 'segments')
    columns.push(
      col('r_score', 'R', numeric),
      col('f_score', 'F', numeric),
      col('m_score', 'M', numeric),
      col('segment', 'Segment'),
    )

  return (
    <>
      {view === 'segments' && (
        <>
          {!!data.segments?.length && (
            <div className="customer-analysis-grid segment-mix-grid">
              <Composition
                title="RFM segment distribution"
                hint="Buyer count by recency, frequency, and monetary segment"
                slices={data.segments.map((row) => ({
                  key: String(row.label),
                  label: String(row.label),
                  value: Number(row.customers),
                  tone: segmentTone(String(row.label)),
                }))}
                format={numeric}
              />
              <Composition
                title="Segment revenue contribution"
                hint="Delivered product sales by the same RFM segments"
                slices={data.segments.map((row) => ({
                  key: String(row.label),
                  label: String(row.label),
                  value: Number(row.sales),
                  tone: segmentTone(String(row.label)),
                }))}
                format={(value) => shortMoney(value, dataset.currency)}
              />
            </div>
          )}
          {!!data.scatter?.length && (
            <div className="customer-feature-grid">
              <section className="panel">
                <header className="panel-header">
                  <div>
                    <h2>Spend and recency by segment</h2>
                    <p>
                      Up to 450 buyers sampled consistently by identifier. Larger points indicate
                      more orders.
                    </p>
                  </div>
                </header>
                <Suspense fallback={null}>
                  <Scatter points={data.scatter} currency={dataset.currency} />
                </Suspense>
              </section>
              <SpendingDistribution points={data.scatter} currency={dataset.currency} />
            </div>
          )}
          <WorkspaceTable
            title="Segment performance"
            note="R, F, and M are dataset percent-rank scores from 1 to 5. Tied values get the same score. Buyers with 90 days since their last matching order enter At risk. At 180 days they enter Inactive."
            rows={(data.segments ?? []).map((row) => ({
              ...row,
              action: actions[String(row.label)],
            }))}
            dataset={dataset}
            period={data.period}
            columns={[
              col('label', 'Segment'),
              col('customers', 'Buyers', numeric),
              col('average_recency', 'Mean recency (days)', detail),
              col('average_orders', 'Orders per buyer', detail),
              col('average_spend', 'Spend per buyer', amount),
              col('sales', 'Product sales', amount),
              col('revenue_share', 'Sales share', percent),
              col('action', 'Suggested action'),
            ]}
          />
        </>
      )}
      {view === 'risk' && (
        <WorkspaceTable
          title="Observed inactivity bands"
          note={`Above threshold means ${data.inactive_days} days or more since the last matching delivered order. Approaching threshold begins at ${Math.ceil(data.inactive_days / 2)} days. These bands describe purchase history and do not confirm churn.`}
          rows={data.activity ?? []}
          dataset={dataset}
          period={data.period}
          columns={[
            col('label', 'Inactivity band'),
            col('customers', 'Buyers', numeric),
            col('average_recency', 'Mean days since last order', detail),
            col('sales', 'Observed product sales', amount),
          ]}
        />
      )}
      <WorkspaceTable
        title={view === 'value' ? 'Observed customer value ranking' : 'Buyer detail'}
        note={
          view === 'value'
            ? 'Observed value sums delivered product prices within the selected scope. Future spending requires a model validated on later purchases. CSV exports the current page.'
            : 'Buyer identifiers are pseudonymous. The ID filter and CSV apply to the detail table.'
        }
        rows={data.rows ?? []}
        columns={columns}
        dataset={dataset}
        period={data.period}
        footer={pager}
      />
    </>
  )
}

function SpendingDistribution({
  points,
  currency,
}: {
  points: Detail['scatter']
  currency: string
}) {
  const spending = points.map(({ monetary }) => monetary).sort((a, b) => a - b)
  const median = spending[Math.floor(spending.length / 2)]
  const width = Math.pow(10, Math.floor(Math.log10(Math.max(median, 1))))
  const bounds = [width, 2 * width, 5 * width, 10 * width]
  const counts = [0, 0, 0, 0, 0]
  for (const value of spending) {
    const bucket = bounds.findIndex((bound) => value < bound)
    counts[bucket === -1 ? bounds.length : bucket] += 1
  }
  const labels = bounds.map((bound, index) =>
    index === 0
      ? 'Below ' + shortMoney(bound, currency)
      : shortMoney(bounds[index - 1], currency) + '–' + shortMoney(bound, currency),
  )
  labels.push(shortMoney(bounds[bounds.length - 1], currency) + '+')
  return (
    <section className="panel">
      <header className="panel-header">
        <div>
          <h2>Spending distribution</h2>
          <p>Observed product sales for the same {count(points.length)} sampled buyers.</p>
        </div>
      </header>
      <Suspense fallback={<div className="skeleton compact-plot-skeleton" />}>
        <Plot
          title="Sampled buyer spending distribution"
          labels={labels}
          traces={[{ label: 'Sampled buyers', values: counts, type: 'bar' }]}
        />
      </Suspense>
    </section>
  )
}
