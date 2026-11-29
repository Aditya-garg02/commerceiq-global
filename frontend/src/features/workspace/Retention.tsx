import { Download, Maximize2 } from 'lucide-react'
import { lazy, Suspense, useState, type CSSProperties } from 'react'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/dialog'
import {
  cash,
  day,
  detail,
  exportTable,
  numeric,
  percent,
  WorkspaceTable,
} from '@/features/workspace/table'
import type { DatasetInfo, Period } from '@/lib/api'
import { count, fixed, money, prettyDate } from '@/lib/format'

const Plot = lazy(() => import('./Plot'))
export type Cohort = {
  cohort: string
  size: number
  repeat_buyers: number
  repeat_rate: number
  second_purchase_days: number | null
  sales: number
}
export type CohortCell = {
  cohort: string
  age: number
  buyers: number
  retention: number
  revenue: number
  revenue_retention: number | null
}
const modes = [
  ['retention', 'Buyer retention'],
  ['buyers', 'Active buyers'],
  ['revenue_retention', 'Revenue retention'],
  ['revenue', 'Cohort revenue'],
] as const
type Metric = (typeof modes)[number][0]
const ages = Array.from({ length: 12 }, (_, i) => i)

export function Retention({
  cohorts,
  cells,
  grain,
  dataset,
  period,
}: {
  cohorts: Cohort[]
  cells: CohortCell[]
  grain: 'week' | 'month'
  dataset: DatasetInfo
  period: Period
}) {
  const [metric, setMetric] = useState<Metric>('retention')
  const [expanded, setExpanded] = useState(false)
  const [first, setFirst] = useState('')
  const [second, setSecond] = useState('')
  const byAge = new Map(cells.map((cell) => [cell.cohort + ':' + cell.age, cell]))
  const symbol = grain === 'month' ? 'M' : 'W'
  const highest = Math.max(
    0,
    ...cells.filter(({ age }) => age > 0).map((cell) => cell[metric] ?? 0),
  )
  const text = (value: number) =>
    metric === 'revenue'
      ? money(value, dataset.currency)
      : metric === 'buyers'
        ? count(value)
        : fixed(value) + '%'
  const label = modes.find(([key]) => key === metric)?.[1] ?? ''
  const chosen = cohorts.find((c) => c.cohort === first) ?? cohorts[0]
  const comparison = cohorts.find((c) => c.cohort === second) ?? cohorts[1]
  const traces = [chosen, comparison]
    .filter((record, index) => record && (index === 0 || record.cohort !== chosen?.cohort))
    .map(({ cohort }) => ({
      label: prettyDate(cohort),
      values: ages.map((age) => byAge.get(cohort + ':' + age)?.[metric] ?? null),
    }))

  const matrix = (
    <div
      className="table-overflow retention-scroll"
      tabIndex={0}
      aria-label={`${label} by acquisition ${grain}`}
    >
      <table className="retention-matrix">
        <thead>
          <tr>
            <th scope="col">Acquired</th>
            <th scope="col">Size</th>
            {ages.map((age) => (
              <th scope="col" key={age}>
                {symbol}
                {age}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {cohorts.map(({ cohort, size }) => (
            <tr key={cohort}>
              <th scope="row">
                <button
                  type="button"
                  className="text-link"
                  aria-label={'Compare cohort ' + prettyDate(cohort)}
                  onClick={() => setFirst(cohort)}
                >
                  {prettyDate(cohort)}
                </button>
              </th>
              <td>{count(size)}</td>
              {ages.map((age) => {
                const cell = byAge.get(cohort + ':' + age)
                const value = cell?.[metric]
                const caption =
                  value == null
                    ? cell
                      ? 'Unavailable: initial cohort revenue is zero'
                      : 'Period outside complete coverage'
                    : text(value)
                const strength =
                  value == null || !highest || age === 0
                    ? 0
                    : Math.sqrt(Math.max(0, value) / highest)
                return (
                  <td
                    key={age}
                    title={prettyDate(cohort) + ' · ' + symbol + age + ' · ' + caption}
                    className={value == null ? 'retention-unavailable' : 'retention-observed'}
                    data-baseline={age === 0 && value != null}
                    style={{ '--retention-strength': strength } as CSSProperties}
                  >
                    {value == null ? <span aria-label={caption}>—</span> : caption}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )

  return (
    <>
      <section className="panel retention-panel">
        <header className="panel-header">
          <div>
            <h2>Acquisition cohort heatmap</h2>
            <p>Up to 18 acquisition cohorts, with 12 periods of follow-up.</p>
          </div>
        </header>
        {cohorts.length ? (
          <>
            <div className="retention-toolbar">
              <label className="form-field">
                Heatmap metric
                <select
                  value={metric}
                  onChange={(event) => setMetric(event.target.value as Metric)}
                >
                  {modes.map(([value, name]) => (
                    <option key={value} value={value}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <Button
                size="small"
                aria-label="Export cohort heatmap"
                onClick={() =>
                  exportTable(
                    'Cohort heatmap',
                    cells,
                    [
                      { key: 'cohort', label: 'Acquisition period' },
                      {
                        key: 'age',
                        label:
                          grain === 'month'
                            ? 'Months since acquisition'
                            : 'Weeks since acquisition',
                      },
                      { key: 'buyers', label: 'Active buyers' },
                      { key: 'retention', label: 'Buyer retention (%)' },
                      { key: 'revenue', label: 'Product sales' },
                      { key: 'revenue_retention', label: 'Revenue retention (%)' },
                    ],
                    dataset,
                    period,
                  )
                }
              >
                <Download size={15} /> CSV
              </Button>
              <Button size="small" onClick={() => setExpanded(true)}>
                <Maximize2 size={15} /> Expand heatmap
              </Button>
            </div>
            {matrix}
            <div className="retention-key">
              <span className="heat-baseline" aria-hidden="true" />
              <span>Acquisition period</span>
              <span>Observed zero</span>
              <span className="heat-gradient" aria-hidden="true" />
              <span>{text(highest)} follow-up peak</span>
              <span className="heat-unavailable" aria-hidden="true" />
              <span>Unavailable</span>
            </div>
          </>
        ) : (
          <p className="workspace-note subtle">
            Choose dates containing a complete acquisition {grain} with matching delivered orders.
          </p>
        )}
        <Modal
          open={expanded}
          onOpenChange={setExpanded}
          title="Cohort heatmap"
          description={label + ' · Complete observation periods'}
          className="retention-modal"
        >
          {matrix}
        </Modal>
      </section>
      {traces.length > 0 && (
        <section className="panel">
          <header className="panel-header">
            <div>
              <h2>Cohort comparison</h2>
              <p>
                {label} by {grain} since first purchase.
              </p>
            </div>
          </header>
          <div className="retention-toolbar">
            <label className="form-field">
              First cohort
              <select value={chosen.cohort} onChange={(event) => setFirst(event.target.value)}>
                {cohorts.map(({ cohort }) => (
                  <option key={cohort} value={cohort}>
                    {prettyDate(cohort)}
                  </option>
                ))}
              </select>
            </label>
            {comparison && (
              <label className="form-field">
                Compare with
                <select
                  value={comparison.cohort}
                  onChange={(event) => setSecond(event.target.value)}
                >
                  {cohorts.map(({ cohort }) => (
                    <option key={cohort} value={cohort}>
                      {prettyDate(cohort)}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <Suspense fallback={null}>
            <Plot
              title={label + ' by period since first purchase'}
              labels={ages.map((age) => symbol + age)}
              traces={traces}
              currency={metric === 'revenue' ? dataset.currency : undefined}
              unit={metric === 'retention' || metric === 'revenue_retention' ? '%' : undefined}
            />
          </Suspense>
        </section>
      )}
      <WorkspaceTable
        title="Cohort purchase behavior"
        note="Time to second purchase uses buyers with two matching delivered orders. Product sales include all observed activity within the selected dates."
        rows={cohorts}
        dataset={dataset}
        period={period}
        columns={[
          { key: 'cohort', label: 'Acquired', format: day },
          { key: 'size', label: 'Cohort size', format: numeric },
          { key: 'repeat_buyers', label: 'Repeat buyers', format: numeric },
          { key: 'repeat_rate', label: 'Repeat rate', format: percent },
          { key: 'second_purchase_days', label: 'Mean days to second order', format: detail },
          { key: 'sales', label: 'Product sales', format: cash(dataset.currency) },
        ]}
      />
    </>
  )
}
