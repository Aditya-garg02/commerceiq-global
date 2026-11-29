import { lazy, Suspense } from 'react'
import { count, fixed, money, shortMoney } from '@/lib/format'
import { metrics, type Case, type Result } from './scenarios'

const Plot = lazy(() => import('./Plot'))
const kpis = ['net', 'operating_profit', 'contribution_unit', 'break_even'] as const
const headings = ['Reference', 'Downside', 'Expected', 'Upside']
const measure = (value: number | null, key: keyof Case, currency: string) => {
  if (value === null) return '—'
  if (key === 'units' || key === 'break_even') return count(value)
  if (key === 'gross_margin') return fixed(value) + '%'
  return money(value, currency)
}

export function ScenarioKpis({ result, currency }: { result: Result; currency: string }) {
  const expected = result.cases.expected
  return (
    <aside className="scenario-stack" aria-label="Expected scenario metrics">
      {kpis.map((key) => {
        const delta =
          key === 'net'
            ? result.revenue_change
            : key === 'operating_profit'
              ? result.profit_change
              : null
        return (
          <article className="panel scenario-kpi" key={key}>
            <h2>{metrics[key]}</h2>
            <strong data-testid={'scenario-' + key}>{measure(expected[key], key, currency)}</strong>
            <p>
              {delta?.amount != null
                ? (delta.amount > 0 ? '+' : '') + money(delta.amount, currency) + ' vs reference'
                : key === 'break_even' && expected[key] === null
                  ? 'Requires positive contribution per unit'
                  : 'Expected case'}
            </p>
            {delta?.percent != null && (
              <span className={delta.percent >= 0 ? 'scenario-positive' : 'scenario-negative'}>
                {delta.percent > 0 && '+'}
                {fixed(delta.percent)}%
              </span>
            )}
          </article>
        )
      })}
      <article className="panel scenario-kpi">
        <h2>Estimated marketing ROI</h2>
        <strong>{result.marketing_roi === null ? '—' : fixed(result.marketing_roi) + '%'}</strong>
        <p>Incremental contribution after campaign spend, divided by spend.</p>
      </article>
    </aside>
  )
}

export function ScenarioResults({ result, currency }: { result: Result; currency: string }) {
  const cases = [result.baseline, result.cases.downside, result.cases.expected, result.cases.upside]
  return (
    <>
      <section className="panel scenario-chart">
        <header className="panel-header">
          <div>
            <h2>Scenario comparison</h2>
            <p>Modeled revenue and profit by demand case</p>
          </div>
        </header>
        <Suspense
          fallback={<div className="skeleton workspace-canvas" aria-label="Loading chart" />}
        >
          <Plot
            title="Scenario comparison chart"
            appearance="command"
            compact
            labels={headings}
            currency={currency}
            traces={[
              { label: 'Net revenue', values: cases.map((item) => item.net), type: 'bar' },
              {
                label: 'Operating profit',
                values: cases.map((item) => item.operating_profit),
                type: 'bar',
              },
            ]}
          />
        </Suspense>
      </section>
      <Waterfall result={result.cases.expected} currency={currency} />
      <Sensitivity result={result} currency={currency} />
      <details className="panel scenario-details">
        <summary>Compare all metrics</summary>
        <div
          className="scenario-scroll"
          tabIndex={0}
          role="region"
          aria-label="Scenario comparison table"
        >
          <table className="scenario-table">
            <thead>
              <tr>
                <th scope="col">Metric</th>
                {headings.map((label) => (
                  <th scope="col" key={label}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(Object.keys(metrics) as (keyof Case)[]).map((key) => (
                <tr key={key}>
                  <th scope="row">{metrics[key]}</th>
                  {cases.map((item, index) => (
                    <td key={headings[index]}>{measure(item[key], key, currency)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  )
}

function Waterfall({ result, currency }: { result: Case; currency: string }) {
  const keys = [
    'gross',
    'discounts',
    'refunds',
    'product_cost',
    'shipping',
    'marketing',
    'fixed',
  ] as const
  let balance = 0
  const flows = keys.map((key, index) => {
    const start = balance
    const amount = result[key] ?? 0
    const change = index && amount ? -amount : amount
    balance += change
    return { key, start, end: balance, change }
  })
  const bars = [
    ...flows,
    { key: 'operating_profit' as const, start: 0, end: balance, change: balance },
  ]
  const lo = Math.min(0, ...bars.map((item) => item.end))
  const hi = Math.max(1, ...bars.map((item) => item.end))
  const scale = (value: number) => ((value - lo) / (hi - lo)) * 100
  return (
    <section className="panel scenario-chart">
      <header className="panel-header">
        <div>
          <h2>Profit waterfall</h2>
          <p>Expected case · revenue through operating profit</p>
        </div>
      </header>
      {result.operating_profit == null ? (
        <p className="scenario-note">
          Enter a unit product cost and selling price to see the waterfall.
        </p>
      ) : (
        <ul className="scenario-waterfall" aria-label="Profit waterfall chart">
          {bars.map(({ key, start, end, change }) => {
            const total = key === 'operating_profit'
            const label = metrics[key]
            return (
              <li key={label} title={label + ' · ' + money(change, currency)}>
                <span>{label}</span>
                <span aria-hidden="true" className="scenario-track">
                  <i className="scenario-axis" style={{ left: scale(0) + '%' }} />
                  <i
                    className={total ? 'scenario-total' : change < 0 ? 'scenario-deduction' : ''}
                    style={{
                      left: scale(Math.min(start, end)) + '%',
                      width: Math.abs(scale(end) - scale(start)) + '%',
                    }}
                  />
                </span>
                <strong>{shortMoney(change, currency)}</strong>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function Sensitivity({ result, currency }: { result: Result; currency: string }) {
  const max = Math.max(
    1,
    ...result.sensitivity.flatMap((row) => row.cells.map((value) => Math.abs(value ?? 0))),
  )
  return (
    <section className="panel scenario-chart">
      <header className="panel-header">
        <div>
          <h2>Price and demand sensitivity</h2>
          <p>Operating profit at each price and unit volume</p>
        </div>
      </header>
      {result.cases.expected.operating_profit == null ? (
        <p className="scenario-note">
          Enter a unit product cost and selling price to evaluate sensitivity.
        </p>
      ) : (
        <div
          className="scenario-scroll scenario-heatmap"
          tabIndex={0}
          role="region"
          aria-label="Sensitivity heatmap"
        >
          <table className="scenario-table">
            <thead>
              <tr>
                <th scope="col">Price / units</th>
                {result.demand_steps.map((units, index) => (
                  <th scope="col" key={index}>
                    {count(units)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.sensitivity.map((row) => (
                <tr key={row.price_change}>
                  <th
                    scope="row"
                    title={row.price === null ? undefined : money(row.price, currency)}
                  >
                    {row.price_change > 0 ? '+' : ''}
                    {row.price_change}%
                  </th>
                  {row.cells.map((value, index) => (
                    <td
                      key={index}
                      data-loss={value !== null && value < 0}
                      data-expected={row.price_change === 0 && index === 2}
                      title={value === null ? undefined : money(value, currency)}
                      style={{
                        background:
                          value === null
                            ? undefined
                            : `color-mix(in srgb, var(--heat) ${12 + (39 * Math.abs(value)) / max}%, var(--surface))`,
                      }}
                    >
                      {value === null ? '—' : shortMoney(value, currency)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
