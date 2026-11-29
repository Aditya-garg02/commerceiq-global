import { ChartNoAxesCombined, Download, MapPin, PackageCheck, UsersRound } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/dialog'
import type { Dashboard, TrendKey } from '@/lib/api'
import { money, count, fixed } from '@/lib/format'
import { describePeriod } from './buckets'
import { downloadDashboardCsv, exportChoices } from './exports'
import { metricDetails } from './metrics'
import { MetricComparison, Sparkline } from './OverviewPanels'

export function CustomerAndDelivery({
  data,
  onSelect,
}: {
  data: Dashboard
  onSelect: (metric: TrendKey) => void
}) {
  const { current, previous } = data
  const measured = current.on_time_deliveries + current.late_deliveries
  const details = [
    {
      title: 'Customer acquisition',
      icon: UsersRound,
      metric: 'new_buyers',
      caption: count(current.returning_buyers) + ' returning buyers',
      note: 'First delivered purchase in the selected source history.',
    },
    {
      title: 'Customer retention',
      icon: ChartNoAxesCombined,
      metric: 'retention_rate',
      caption:
        data.comparison && current.prior_buyers
          ? count(current.retained_buyers ?? 0) +
            ' of ' +
            count(current.prior_buyers) +
            ' prior buyers returned'
          : 'No eligible prior buyer group',
      note: data.comparison
        ? 'Prior period · ' + describePeriod(data.comparison)
        : 'Choose a date range with an equally long, observed prior period.',
    },
    {
      title: 'Delivery performance',
      icon: PackageCheck,
      metric: 'on_time_rate',
      caption: measured
        ? count(current.late_deliveries) + ' late of ' + count(measured) + ' measured'
        : 'No measured deliveries',
      note: 'Arrival on or before the promised calendar date.',
    },
  ] as const
  return (
    <div className="detail-grid" id="customer-delivery">
      {details.map(({ title, icon: Icon, metric, caption, note }) => {
        const value = current[metric]
        const { label, description, format } = metricDetails[metric]
        return (
          <section key={metric} className="panel detail-panel" aria-label={title}>
            <header className="panel-header">
              <div>
                <h2>{title}</h2>
                <p>{caption}</p>
              </div>
              <span className="panel-mark">
                <Icon size={17} />
              </span>
            </header>
            <div className="detail-stat">
              <div>
                <strong>{value == null ? '—' : format(value, data.currency)}</strong>
                <span>{label}</span>
              </div>
              <Sparkline values={data.trend.slice(-18).map((point) => point[metric])} />
            </div>
            <p className="detail-note">{note}</p>
            {previous?.[metric] != null && (
              <div className="detail-comparison">
                <MetricComparison
                  metric={metric}
                  currency={data.currency}
                  current={value}
                  previous={previous[metric]}
                  fallback=""
                />
              </div>
            )}
            <div className="detail-actions">
              <Button
                size="small"
                title={description}
                onClick={() => onSelect(metric)}
                aria-label={'Inspect ' + title.toLowerCase()}
              >
                View trend
              </Button>
              {metric === 'new_buyers' && (
                <Button size="small" variant="ghost" onClick={() => onSelect('returning_buyers')}>
                  Returning buyers
                </Button>
              )}
            </div>
          </section>
        )
      })}
    </div>
  )
}

const stateNames: Record<string, string> = {
  AC: 'Acre',
  AL: 'Alagoas',
  AP: 'Amapá',
  AM: 'Amazonas',
  BA: 'Bahia',
  CE: 'Ceará',
  DF: 'Distrito Federal',
  ES: 'Espírito Santo',
  GO: 'Goiás',
  MA: 'Maranhão',
  MT: 'Mato Grosso',
  MS: 'Mato Grosso do Sul',
  MG: 'Minas Gerais',
  PA: 'Pará',
  PB: 'Paraíba',
  PR: 'Paraná',
  PE: 'Pernambuco',
  PI: 'Piauí',
  RJ: 'Rio de Janeiro',
  RN: 'Rio Grande do Norte',
  RS: 'Rio Grande do Sul',
  RO: 'Rondônia',
  RR: 'Roraima',
  SC: 'Santa Catarina',
  SP: 'São Paulo',
  SE: 'Sergipe',
  TO: 'Tocantins',
}

export function RegionPanel({
  data,
  onFilter,
}: {
  data: Dashboard
  onFilter: (state: string) => void
}) {
  const [inspect, setInspect] = useState(false)
  const share = (sales: number) => (data.current.sales > 0 ? (sales * 100) / data.current.sales : 0)
  const renderStates = (rows: Dashboard['states']) => (
    <div className="region-list">
      {rows.map(({ state, sales, orders }) => (
        <button
          key={state}
          type="button"
          onClick={() => {
            setInspect(false)
            onFilter(state)
          }}
          aria-label={
            'Filter by customer state ' +
            (data.dataset === 'olist' || data.dataset.startsWith('modern')
              ? (stateNames[state] ?? state)
              : state)
          }
        >
          <span className="state-code">{state}</span>
          <span className="region-name">
            {data.dataset === 'olist' || data.dataset.startsWith('modern')
              ? (stateNames[state] ?? state)
              : state}
            <small>{count(orders)} delivered orders</small>
            <span className="rank-track" aria-hidden="true">
              <span style={{ width: share(sales) + '%' }} />
            </span>
          </span>
          <span className="region-value">
            <strong>{money(sales, data.currency)}</strong>
            <small>{fixed(share(sales))}% of sales</small>
          </span>
        </button>
      ))}
      {!rows.length && <p className="subtle">No regional sales in this selection.</p>}
    </div>
  )
  return (
    <section className="panel region-panel" id="dashboard-regions">
      <header className="panel-header">
        <div>
          <h2>Sales by state</h2>
          <p>Delivered sales and share by customer state</p>
        </div>
        <span className="panel-mark">
          <MapPin size={17} />
        </span>
      </header>
      {renderStates(data.states.slice(0, 6))}
      {data.states.length > 6 && (
        <div className="region-actions">
          <Button size="small" onClick={() => setInspect(true)}>
            View all states
          </Button>
        </div>
      )}
      <Modal
        open={inspect}
        onOpenChange={setInspect}
        title="Sales by state"
        description="Select a state to filter the dashboard. Share uses all delivered product sales in the selection."
      >
        {renderStates(data.states)}
      </Modal>
    </section>
  )
}

export function DashboardExports({
  data,
  onDownload,
}: {
  data: Dashboard
  onDownload: () => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button size="small" onClick={() => setOpen(true)}>
        <Download size={15} /> Export CSV
      </Button>
      <Modal
        open={open}
        onOpenChange={setOpen}
        title="Export dashboard data"
        description="Each CSV uses the current date range and commerce filters. Trend exports include observed prior sales where available."
      >
        <div className="export-list">
          {(Object.keys(exportChoices) as (keyof typeof exportChoices)[]).map((kind) => (
            <Button
              key={kind}
              onClick={() => {
                downloadDashboardCsv(data, kind)
                onDownload()
              }}
            >
              <Download size={15} /> {exportChoices[kind]}
            </Button>
          ))}
        </div>
      </Modal>
    </>
  )
}
