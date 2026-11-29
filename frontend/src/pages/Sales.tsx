import { useQuery } from '@tanstack/react-query'
import { lazy, Suspense, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { PageState } from '@/components/PageState'
import {
  cash,
  day,
  detail,
  human,
  numeric,
  percent,
  shortId,
  WorkspaceTable,
  type Column,
  type Row,
} from '@/features/workspace/table'
import { LoadState, useWorkspace, WorkspaceHeading } from '@/features/workspace/selection'
import { filterQueryString, request, type DatasetInfo, type Period } from '@/lib/api'
import { fixed, prettyDate, shortMoney } from '@/lib/format'
import type { CSSProperties } from 'react'

const Plot = lazy(() => import('@/features/workspace/Plot'))
const BrazilMap = lazy(() => import('@/features/workspace/BrazilMap'))
const Treemap = lazy(() => import('@/features/workspace/Treemap'))
const monthName = new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'UTC' })

const titles = {
  revenue: ['Revenue analytics', 'Explore delivered product sales over time and by category.'],
  products: ['Product analytics', 'Rank delivered items by sales, share, demand, and ABC class.'],
  geography: [
    'Geographic analytics',
    'Explore sales, orders, and delivery by customer state or city.',
  ],
  orders: [
    'Order analytics',
    'Review order status, payment methods, installments, and delivery performance.',
  ],
  sellers: ['Seller performance', 'Compare seller sales, delivery reliability, and concentration.'],
} as const

type View = keyof typeof titles
export const grains = [
  ['day', 'Daily'],
  ['week', 'Weekly'],
  ['month', 'Monthly'],
  ['quarter', 'Quarterly'],
  ['year', 'Yearly'],
] as const
export type Grain = (typeof grains)[number][0]
type SalesData = {
  rows: Row[]
  period: Period
  currency: string
  total?: number
  comparison?: Period | null
  categories?: Row[]
  seasonal?: Row[]
  demand?: Row[]
  statuses?: Row[]
  payments?: Row[]
  installments?: Row[]
  distributions?: Row[]
  top_five_share?: number | null
  hhi?: number | null
}

function toNumbers(rows: Row[], key: string) {
  return rows.map((row) => (row[key] == null ? null : Number(row[key])))
}
function periods(rows: Row[]) {
  return rows.map((row) => prettyDate(String(row.date)))
}

const orderBrackets = [
  'Below zero',
  '0–24.99',
  '25–49.99',
  '50–99.99',
  '100–199.99',
  '200–499.99',
  '500–999.99',
  '1,000+',
]
const deliveryBrackets = ['Below zero', '0–2', '3–5', '6–10', '11–15', '16–30', '31–60', '61+']

export default function Sales() {
  const { view: path } = useParams()
  const view = path && path in titles ? (path as View) : 'revenue'
  return <SalesView key={view} view={view} />
}

function SalesView({ view }: { view: View }) {
  const { dataset, filters, update } = useWorkspace()
  const source = dataset.data
  const [grain, setGrain] = useState<Grain>('month')
  const [order, setOrder] = useState('highest')
  const [geography, setGeography] = useState('state')
  const [page, setPage] = useState(1)
  const pageSize = view === 'geography' && geography === 'state' ? 50 : 20
  const queryFilters = filterQueryString(filters)
  const criteria = { grain, order, geography, page: String(page), page_size: String(pageSize) }
  for (const [key, value] of Object.entries(criteria)) queryFilters.set(key, value)
  const sales = useQuery({
    queryKey: ['sales-workspace', view, queryFilters.toString()],
    queryFn: ({ signal }) => request<SalesData>('/api/sales/' + view + '?' + queryFilters, signal),
    enabled: Boolean(source?.ready),
    staleTime: 30_000,
  })
  const [title, description] = titles[view]
  return (
    <div className="page sales-page">
      <WorkspaceHeading
        title={title}
        description={description}
        dataset={source}
        filters={filters}
        update={(next) => {
          setPage(1)
          update(next)
        }}
      />
      {source?.ready && (
        <div className="workspace-controls">
          {(view === 'revenue' || view === 'orders' || view === 'products') && (
            <label className="form-field">
              Time aggregation
              <select value={grain} onChange={(event) => setGrain(event.target.value as Grain)}>
                {grains.map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {(view === 'products' || view === 'geography' || view === 'sellers') && (
            <label className="form-field">
              Sort by sales
              <select
                value={order}
                onChange={(event) => {
                  setOrder(event.target.value)
                  setPage(1)
                }}
              >
                <option value="highest">Highest first</option>
                <option value="lowest">Lowest first</option>
              </select>
            </label>
          )}
          {view === 'geography' && (
            <label className="form-field">
              Regional breakdown
              <select
                value={geography}
                onChange={(event) => {
                  setGeography(event.target.value)
                  setPage(1)
                }}
              >
                <option value="state">State</option>
                <option value="city">City</option>
              </select>
            </label>
          )}
        </div>
      )}
      <LoadState query={dataset} title="Dataset unavailable">
        {!source?.ready ? (
          <PageState title="This dataset is awaiting records" />
        ) : (
          <LoadState query={sales} title="Sales analysis unavailable">
            {sales.data && (
              <Results
                data={sales.data}
                view={view}
                source={source}
                geography={geography}
                onState={(state) => {
                  update({ state: filters.state === state ? '' : state })
                  setPage(1)
                  setGeography('city')
                }}
                onProduct={(product) => {
                  update({ product: filters.product === product ? '' : product })
                  setPage(1)
                }}
                onSeller={(seller) => {
                  update({ seller: filters.seller === seller ? '' : seller })
                  setPage(1)
                }}
                pager={
                  sales.data.total != null && (sales.data.total > pageSize || page > 1) ? (
                    <div className="table-pager">
                      <span>Page {page}</span>
                      <div>
                        <Button
                          size="small"
                          disabled={page === 1}
                          onClick={() => setPage(page - 1)}
                        >
                          Previous
                        </Button>
                        <Button
                          size="small"
                          disabled={page * pageSize >= sales.data.total}
                          onClick={() => setPage(page + 1)}
                        >
                          Next
                        </Button>
                      </div>
                    </div>
                  ) : null
                }
              />
            )}
          </LoadState>
        )}
      </LoadState>
    </div>
  )
}

function Results({
  data,
  view,
  source,
  geography,
  onState,
  onProduct,
  onSeller,
  pager,
}: {
  data: SalesData
  view: View
  source: DatasetInfo
  geography: string
  onState: (value: string) => void
  onProduct: (value: string) => void
  onSeller: (value: string) => void
  pager: React.ReactNode
}) {
  const amount = cash(data.currency)
  const base = { dataset: source, period: data.period }
  const col = (key: string, label: string, format?: Column['format']): Column => ({
    key,
    label,
    format,
  })
  const rows = data.rows
  const sales = col('sales', 'Product sales', amount)
  const units = col('units', 'Units', numeric)
  const orders = col('orders', 'Orders', numeric)
  const aov = col('aov', 'Avg. order value', amount)
  const onTime = col('on_time_rate', 'On time', percent)
  const plotRows = rows.slice(-180)
  const seasonal: Row[] = (data.seasonal ?? []).map((row) => ({
    ...row,
    label: monthName.format(new Date(Date.UTC(2000, Number(row.month) - 1, 1))),
  }))
  const seasonalMaximum = Math.max(1, ...seasonal.map((entry) => Number(entry.sales)))
  const periodCaption = (
    <p className="analysis-period subtle">
      {prettyDate(data.period.start)} – {prettyDate(data.period.end)} · {data.currency}
    </p>
  )
  return (
    <>
      {periodCaption}
      <div className="workspace-results">
        {view === 'revenue' && (
          <>
            <div className="sales-display-grid">
              <section className="panel">
                <header className="panel-header">
                  <div>
                    <h2>Product sales trend</h2>
                    <p>
                      Delivered product sales and the moving average across three observed buckets.
                    </p>
                  </div>
                </header>
                <Suspense
                  fallback={
                    <p className="workspace-note" role="status">
                      Loading chart…
                    </p>
                  }
                >
                  <Plot
                    title="Product sales over time"
                    labels={periods(plotRows)}
                    currency={data.currency}
                    traces={[
                      { label: 'Product sales', values: toNumbers(plotRows, 'sales') },
                      {
                        label: '3-period average',
                        values: toNumbers(plotRows, 'moving_average'),
                        dashed: true,
                      },
                    ]}
                  />
                </Suspense>
              </section>
              <section className="panel">
                <header className="panel-header">
                  <div>
                    <h2>Category treemap</h2>
                    <p>Delivered product sales by category</p>
                  </div>
                </header>
                {data.categories?.some((row) => Number(row.sales) > 0) ? (
                  <Suspense fallback={<div className="skeleton compact-plot-skeleton" />}>
                    <Treemap
                      title="Category sales treemap"
                      currency={data.currency}
                      items={data.categories.map((row) => ({
                        key: String(row.label),
                        label: String(row.label),
                        value: Number(row.sales),
                      }))}
                    />
                  </Suspense>
                ) : (
                  <p className="workspace-note subtle">No category sales in this selection.</p>
                )}
              </section>
            </div>
            {seasonal.length > 0 && (
              <section className="panel">
                <header className="panel-header">
                  <div>
                    <h2>Calendar-month sales heatmap</h2>
                    <p>Mean delivered product sales using only complete observed months.</p>
                  </div>
                </header>
                <div className="sales-seasonal-grid">
                  {seasonal.map((row) => (
                    <div
                      key={String(row.label)}
                      className="seasonal-cell"
                      style={
                        {
                          '--retention-strength': Math.sqrt(
                            Math.max(0, Number(row.sales)) / seasonalMaximum,
                          ),
                        } as CSSProperties
                      }
                      title={
                        row.label +
                        ' · ' +
                        amount(row.sales) +
                        ' · ' +
                        numeric(row.observations) +
                        ' complete months'
                      }
                    >
                      <span>{String(row.label).slice(0, 3)}</span>
                      <strong>{shortMoney(Number(row.sales), data.currency)}</strong>
                    </div>
                  ))}
                </div>
              </section>
            )}
            <WorkspaceTable
              {...base}
              title="Revenue by period"
              rows={rows}
              note="Growth compares complete, nonzero baselines in the selected dates. The chart displays up to 180 recent periods."
              columns={[
                col('date', 'Period start', day),
                sales,
                orders,
                aov,
                col('growth', 'Period growth', percent),
                col('year_growth', 'Year-over-year', percent),
                col('moving_average', 'Moving average', amount),
                col('cumulative', 'Cumulative sales', amount),
              ]}
            />
            <WorkspaceTable
              {...base}
              title="Sales by category"
              rows={data.categories ?? []}
              columns={[col('label', 'Category'), sales, units]}
            />
            {seasonal.length > 0 && (
              <WorkspaceTable
                {...base}
                title="Sales seasonality"
                note="Mean sales per calendar month using complete observed months."
                rows={seasonal}
                columns={[
                  col('label', 'Calendar month'),
                  col('sales', 'Mean product sales', amount),
                  col('observations', 'Complete months', numeric),
                ]}
              />
            )}
          </>
        )}
        {view === 'products' && (
          <>
            {!!data.demand?.length && (
              <section className="panel">
                <header className="panel-header">
                  <div>
                    <h2>Selected product demand</h2>
                    <p>Delivered units over time.</p>
                  </div>
                </header>
                <Suspense fallback={null}>
                  <Plot
                    title="Selected product demand"
                    labels={periods(data.demand.slice(-180))}
                    traces={[
                      {
                        label: 'Delivered units',
                        values: toNumbers(data.demand.slice(-180), 'units'),
                        type: 'bar',
                      },
                    ]}
                  />
                </Suspense>
              </section>
            )}
            <WorkspaceTable
              {...base}
              title="Product ranking and ABC analysis"
              rows={rows}
              footer={pager}
              note="A covers the first 80% of sales, B the next 15%, and C the remainder by cumulative contribution. CSV exports the current page."
              columns={[
                col('rank', 'Rank', numeric),
                col('id', 'Product ID', shortId),
                col('category', 'Category', human),
                sales,
                units,
                orders,
                col('share', 'Share', percent),
                col('cumulative_share', 'Pareto share', percent),
                col('abc', 'ABC class'),
              ]}
              onRow={(row) => onProduct(String(row.id))}
              actionLabel={(row) => 'Filter by product ' + row.id}
            />
          </>
        )}
        {view === 'geography' && (
          <>
            {source.kind !== 'custom' && geography === 'state' && rows.length > 0 && (
              <section className="panel">
                <header className="panel-header">
                  <div>
                    <h2>Brazil sales map</h2>
                    <p>Delivered product sales by customer state.</p>
                  </div>
                </header>
                <Suspense
                  fallback={
                    <p className="workspace-note" role="status">
                      Loading Brazil map…
                    </p>
                  }
                >
                  <BrazilMap
                    values={rows.map((row) => ({
                      name: String(row.state),
                      value: Number(row.sales),
                    }))}
                    currency={data.currency}
                    onState={onState}
                  />
                </Suspense>
              </section>
            )}
            <WorkspaceTable
              {...base}
              title={geography === 'state' ? 'State performance' : 'City performance'}
              note={
                data.comparison
                  ? 'Order growth uses the prior equal-length period. City exports cover the current page.'
                  : 'Select dates with a comparable prior period to see regional growth.'
              }
              rows={rows}
              columns={[
                col('state', 'State'),
                ...(geography === 'city' ? [col('city', 'City', human)] : []),
                sales,
                orders,
                col('customers', 'Customers', numeric),
                aov,
                col('order_growth', 'Order growth', percent),
                onTime,
                col('delivery_days', 'Avg. delivery days', detail),
              ]}
              footer={pager}
              onRow={geography === 'state' ? (row) => onState(String(row.state)) : undefined}
              actionLabel={(row) => 'Explore state ' + row.state}
            />
          </>
        )}
        {view === 'orders' && (
          <>
            <WorkspaceTable
              {...base}
              title="Order status"
              rows={data.statuses ?? []}
              columns={[col('status', 'Status', human), orders]}
            />
            <WorkspaceTable
              {...base}
              title="Cancellations and late deliveries over time"
              rows={rows}
              columns={[
                col('date', 'Period start', day),
                orders,
                col('canceled', 'Canceled', numeric),
                col('late', 'Late deliveries', numeric),
                col('measured_deliveries', 'Measured deliveries', numeric),
              ]}
            />
            <WorkspaceTable
              {...base}
              title="Payment methods"
              rows={data.payments ?? []}
              note="Payment splits are counted as separate payment records on matched orders."
              columns={[
                col('method', 'Method', human),
                col('payments', 'Payment records', numeric),
                orders,
                col('amount', 'Collected amount', amount),
              ]}
            />
            <WorkspaceTable
              {...base}
              title="Installment distribution"
              rows={data.installments ?? []}
              columns={[
                col('installments', 'Installments', numeric),
                col('payments', 'Payment records', numeric),
                col('amount', 'Collected amount', amount),
              ]}
            />
            <WorkspaceTable
              {...base}
              title="Order and delivery distributions"
              rows={(data.distributions ?? []).map((row) => ({
                ...row,
                bracket: (row.metric === 'Delivery days' ? deliveryBrackets : orderBrackets)[
                  Number(row.bucket)
                ],
              }))}
              columns={[col('metric', 'Measurement'), col('bracket', 'Range'), orders]}
            />
          </>
        )}
        {view === 'sellers' && (
          <>
            <div className="workspace-metric-pair">
              <div className="panel">
                <span>Top five seller share</span>
                <strong>
                  {data.top_five_share == null ? '—' : fixed(data.top_five_share) + '%'}
                </strong>
              </div>
              <div className="panel">
                <span>Sales concentration (HHI)</span>
                <strong>{data.hhi == null ? '—' : fixed(data.hhi)}</strong>
              </div>
            </div>
            <WorkspaceTable
              {...base}
              title="Seller ranking"
              rows={rows}
              footer={pager}
              note="Order metrics are attributed to each participating seller. Sales use matching line prices."
              columns={[
                col('rank', 'Rank', numeric),
                col('id', 'Seller ID', shortId),
                col('city', 'City', human),
                col('state', 'State'),
                sales,
                units,
                orders,
                col('share', 'Sales share', percent),
                col('review_score', 'Mean review', detail),
                onTime,
              ]}
              onRow={(row) => onSeller(String(row.id))}
              actionLabel={(row) => 'Filter by seller ' + row.id}
            />
          </>
        )}
      </div>
    </>
  )
}
