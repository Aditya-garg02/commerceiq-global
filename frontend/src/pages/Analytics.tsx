import { useQuery } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { DashboardSkeleton, PageState } from '@/components/PageState'
import { Button } from '@/components/ui/button'
import { FilterToolbar, useDashboardFilters } from '@/features/dashboard/filters'
import { analysisQuery, views, type View } from '@/features/datasets/analysis'
import { ProvenanceBadge } from '@/features/datasets/Source'
import { useActiveDataset } from '@/features/datasets/active'
import { count, fixed, money, prettyDate, words } from '@/lib/format'

const monthLabel = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})
const monthName = (month: string) => monthLabel.format(new Date(month))

function DataTable({ headers, rows }: { headers: string[]; rows: ReactNode[][] }) {
  return (
    <div className="table-overflow analysis-table" tabIndex={0} aria-label="Analysis results">
      <table>
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header} scope="col">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map((value, column) => (
                <td key={column}>{value}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function Analytics() {
  const [view, setView] = useState<View>('segmentation')
  const { filters, update } = useDashboardFilters()
  const dataset = useActiveDataset()
  const coverage = dataset.data?.coverage
  const analysis = useQuery({ ...analysisQuery(view, filters), enabled: !!coverage })
  const data = analysis.data
  const amount = (value: number | null) => (value == null ? '—' : money(value, data?.currency))
  const format = (value: number | null) => (value == null ? '—' : fixed(value))

  return (
    <div className="page analytics-page">
      <section className="page-heading">
        <div>
          {dataset.data && (
            <div className="page-context">
              <ProvenanceBadge dataset={dataset.data} />
              <strong>{dataset.data.name}</strong>
              {coverage && <span>Data through {prettyDate(coverage.end)}</span>}
            </div>
          )}
          <h1>Analytics workspace</h1>
          <p>
            Customer behavior, sales forecasting, distributions, and unit economics for the active
            dataset.
          </p>
        </div>
        {coverage && dataset.data && (
          <FilterToolbar
            key={dataset.data.id}
            coverage={coverage}
            dataset={dataset.data}
            filters={filters}
            update={update}
          />
        )}
      </section>
      <div className="analysis-tabs" role="group" aria-label="Analysis">
        {(Object.keys(views) as View[]).map((key) => (
          <Button
            key={key}
            aria-pressed={key === view}
            variant={key === view ? 'default' : 'outline'}
            onClick={() => setView(key)}
          >
            {views[key]}
          </Button>
        ))}
      </div>
      {dataset.isError ? (
        <PageState title="Workspace unavailable" error={dataset.error} retry={dataset.refetch} />
      ) : dataset.isPending ? (
        <DashboardSkeleton />
      ) : !coverage ? (
        <PageState title="This dataset is awaiting records" />
      ) : analysis.isError ? (
        <PageState title="Analysis unavailable" error={analysis.error} retry={analysis.refetch} />
      ) : !data ? (
        <DashboardSkeleton />
      ) : (
        <>
          <div className="analysis-period subtle">
            {prettyDate(data.period.start)} – {prettyDate(data.period.end)} · {data.currency}
          </div>
          {data.view === 'segmentation' && (
            <section className="panel">
              <header className="panel-header">
                <div>
                  <h2>Customer segmentation</h2>
                  <p>Recency, order frequency, and spend on matching delivered orders.</p>
                </div>
              </header>
              <p className="analysis-summary">
                Inactive buyers last ordered more than 90 days before the selection end. Champions
                placed at least three orders and ranked in the top 20% by spend threshold. Other
                buyers with three or more orders are Loyal. A single order in the last 30 days
                qualifies as Recent.
              </p>
              {data.rows.length ? (
                <DataTable
                  headers={[
                    'Segment',
                    'Customers',
                    'Days since last order',
                    'Avg. orders',
                    'Avg. spend',
                    'Sales',
                  ]}
                  rows={data.rows.map((row) => [
                    row.segment,
                    count(row.customers),
                    fixed(row.average_recency),
                    fixed(row.average_orders),
                    amount(row.average_spend),
                    amount(row.sales),
                  ])}
                />
              ) : (
                <p className="analysis-summary subtle">
                  The selection contains no delivered buyers.
                </p>
              )}
            </section>
          )}
          {data.view === 'cohorts' && (
            <section className="panel">
              <header className="panel-header">
                <div>
                  <h2>Monthly acquisition and retention</h2>
                  <p>
                    Share of each acquisition cohort with a matching delivered order in subsequent
                    months.
                  </p>
                </div>
              </header>
              <p className="analysis-summary">
                Up to 12 recent acquisition cohorts. Month 0 is the acquisition month. Dashes mark
                months outside the selected coverage.
              </p>
              {data.rows.length ? (
                <CohortTable rows={data.rows} />
              ) : (
                <p className="analysis-summary subtle">
                  No eligible acquisition cohorts in this selection.
                </p>
              )}
            </section>
          )}
          {data.view === 'forecasts' && (
            <section className="panel">
              <header className="panel-header">
                <div>
                  <h2>Monthly sales forecast</h2>
                  <p>Baseline estimate using the most recent complete month.</p>
                </div>
              </header>
              {data.predictions.length ? (
                <>
                  <p className="analysis-summary">
                    Rolling backtest MAE {amount(data.backtest_mae)} across {data.backtest_periods}{' '}
                    one-month comparisons. Forecast values are estimates.
                  </p>
                  <ForecastBars
                    history={data.history}
                    predictions={data.predictions}
                    currency={data.currency}
                  />
                </>
              ) : (
                <p className="analysis-summary subtle">
                  Select at least four complete calendar months to calculate this baseline.
                </p>
              )}
            </section>
          )}
          {data.view === 'statistics' && (
            <section className="panel">
              <header className="panel-header">
                <div>
                  <h2>Order distributions</h2>
                  <p>Descriptive statistics for recorded delivered-order measurements.</p>
                </div>
              </header>
              {data.rows.length ? (
                <DataTable
                  headers={[
                    'Metric',
                    'Observations',
                    'Mean',
                    'Median',
                    '90th percentile',
                    'Std. deviation',
                    'Minimum',
                    'Maximum',
                  ]}
                  rows={data.rows.map((row) => {
                    const display = row.metric === 'order_value' ? amount : format
                    return [
                      words(row.metric),
                      count(row.observations),
                      display(row.mean),
                      display(row.median),
                      display(row.p90),
                      display(row.standard_deviation),
                      display(row.minimum),
                      display(row.maximum),
                    ]
                  })}
                />
              ) : (
                <p className="analysis-summary subtle">
                  No applicable recorded measurements for this selection.
                </p>
              )}
            </section>
          )}
          {data.view === 'economics' && (
            <>
              <section className="panel">
                <header className="panel-header">
                  <div>
                    <h2>Product economics</h2>
                    <p>
                      Delivered item sales net of recorded discounts. Profit also deducts recorded
                      refunds and item costs.
                    </p>
                  </div>
                </header>
                {data.financial ? (
                  <>
                    <p className="analysis-summary">
                      Cost coverage {count(data.financial.cost_coverage)} of{' '}
                      {count(data.financial.delivered_lines)} delivered lines. Shipping and
                      operating expenses are outside this calculation.
                    </p>
                    <DataTable
                      headers={[
                        'Net sales',
                        'Refunds',
                        'Discounts',
                        'Item cost',
                        'Gross profit',
                        'Gross margin',
                      ]}
                      rows={[
                        [
                          amount(data.financial.net_sales),
                          amount(data.financial.refunds),
                          amount(data.financial.discounts),
                          amount(data.financial.cost),
                          amount(data.financial.gross_profit),
                          data.financial.gross_margin == null
                            ? '—'
                            : fixed(data.financial.gross_margin) + '%',
                        ],
                      ]}
                    />
                  </>
                ) : (
                  <p className="analysis-summary subtle">
                    This source has no product costs, discounts, or refund amounts.
                  </p>
                )}
              </section>
              <section className="panel analysis-secondary">
                <header className="panel-header">
                  <div>
                    <h2>Marketing channels</h2>
                    <p>Attribution for matched delivered orders with a recorded channel.</p>
                  </div>
                </header>
                {data.marketing.length ? (
                  <DataTable
                    headers={['Channel', 'Orders', 'Distinct buyers', 'Product sales']}
                    rows={data.marketing.map((row) => [
                      words(row.channel),
                      count(row.orders),
                      count(row.buyers),
                      amount(row.sales),
                    ])}
                  />
                ) : (
                  <p className="analysis-summary subtle">
                    No channel attribution in this selection.
                  </p>
                )}
              </section>
            </>
          )}
        </>
      )}
    </div>
  )
}

type CohortPoint = {
  cohort: string
  cohort_size: number
  age: number
  buyers: number
  retention: number
}
function CohortTable({ rows }: { rows: CohortPoint[] }) {
  const cohorts = new Map<string, CohortPoint[]>()
  for (const row of rows) {
    const group = cohorts.get(row.cohort)
    if (group) group.push(row)
    else cohorts.set(row.cohort, [row])
  }
  const ages = Array.from({ length: 12 }, (_, age) => age)
  return (
    <div
      className="table-overflow analysis-table cohort-grid"
      tabIndex={0}
      aria-label="Cohort retention values"
    >
      <table>
        <thead>
          <tr>
            <th scope="col">Acquired</th>
            <th scope="col">Buyers</th>
            {ages.map((age) => (
              <th key={age} scope="col">
                M{age}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from(cohorts, ([month, points]) => (
            <tr key={month}>
              <th scope="row">{monthName(month)}</th>
              <td>{count(points[0].cohort_size)}</td>
              {ages.map((age) => {
                const point = points.find((entry) => entry.age === age)
                return (
                  <td
                    key={age}
                    title={
                      point ? count(point.buyers) + ' retained buyers' : 'Outside selected coverage'
                    }
                  >
                    {point ? (
                      <span
                        className="retention-cell"
                        style={{
                          backgroundColor:
                            'color-mix(in srgb, var(--accent) ' +
                            (8 + point.retention * 0.45) +
                            '%, var(--surface))',
                        }}
                      >
                        {fixed(point.retention)}%
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

type SalesPoint = { month: string; sales: number }
function ForecastBars({
  history,
  predictions,
  currency,
}: {
  history: SalesPoint[]
  predictions: SalesPoint[]
  currency: string
}) {
  const bars = [
    ...history.slice(-8).map((point) => ({ ...point, predicted: false })),
    ...predictions.map((point) => ({ ...point, predicted: true })),
  ]
  const max = Math.max(1, ...bars.map((point) => point.sales))
  return (
    <div className="forecast-bars">
      {bars.map(({ month, sales, predicted }) => (
        <div className="forecast-row" key={month}>
          <span>{monthName(month)}</span>
          <span
            className={'rank-track' + (predicted ? ' forecast-prediction' : '')}
            aria-hidden="true"
          >
            <span style={{ width: (100 * sales) / max + '%' }} />
          </span>
          <strong>
            {money(sales, currency)}
            {predicted && <small>Estimate</small>}
          </strong>
        </div>
      ))}
    </div>
  )
}
