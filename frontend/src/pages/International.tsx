import { useQuery } from '@tanstack/react-query'
import { Banknote, CalendarDays, ChartNoAxesCombined, Package, ReceiptText } from 'lucide-react'
import { lazy, Suspense, useCallback, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { PageState } from '@/components/PageState'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/dialog'
import { useActiveDataset } from '@/features/datasets/active'
import { GlobalHeading, MetricStrip, WorldPanel } from '@/features/workspace/GlobalPanels'
import { LoadState } from '@/features/workspace/selection'
import { cash, human, numeric, percent, WorkspaceTable, type Row } from '@/features/workspace/table'
import { request, type DatasetInfo, type Period } from '@/lib/api'
import { money, prettyDate } from '@/lib/format'

const Plot = lazy(() => import('@/features/workspace/Plot'))
const ProfitScatter = lazy(() => import('@/features/workspace/ProfitScatter'))
const countriesInEnglish = new Intl.DisplayNames('en', { type: 'region' })
const usd = cash('USD')
type Country = {
  country: string
  code: string | null
  name: string
  sales: number
  orders: number
  buyers: number
  refunds: number
}
type SalesPoint = {
  date: string
  sales: number
  gross_profit: number
  refunds: number
  orders: number
}
type Sales = {
  source: DatasetInfo
  period: Period
  summary: Row
  countries: Country[]
  categories: Row[]
  payments: Row[]
  statuses: Row[]
  trend: SalesPoint[]
}

export default function International() {
  const source = useActiveDataset()
  return (
    <div className="page global-page international-page">
      <GlobalHeading
        title="International sales"
        description="Merchandise performance, payments, and refunds by country."
        dataset={source.data}
      />
      <LoadState query={source} title="Sales source unavailable">
        {source.data?.ready && source.data.coverage ? (
          <InternationalWorkspace source={source.data} coverage={source.data.coverage} />
        ) : (
          <PageState
            title="Import Analytics Engineering"
            description="From the backend directory, run python -m app.datasets.global_load analytics-engineering after applying migrations."
          />
        )}
      </LoadState>
    </div>
  )
}

function InternationalWorkspace({ source, coverage }: { source: DatasetInfo; coverage: Period }) {
  const [search, setParams] = useSearchParams()
  const start = search.get('start') ?? coverage.start
  const end = search.get('end') ?? coverage.end
  const country = search.get('country') ?? ''
  const bucket = search.get('bucket') ?? 'month'
  const query = new URLSearchParams({ start, end, bucket })
  if (country) query.set('country', country)
  const sales = useQuery({
    queryKey: ['international', query.toString()],
    queryFn: ({ signal }) => request<Sales>('/api/international?' + query, signal),
    staleTime: 30_000,
  })

  return (
    <>
      <SalesFilters
        key={start + end}
        period={{ start, end }}
        coverage={coverage}
        country={country}
        bucket={bucket}
        countries={source.metadata.countries ?? []}
        onChange={(changes) =>
          setParams((previous) => {
            const next = new URLSearchParams(previous)
            Object.entries(changes).forEach(([key, value]) => {
              if (value) next.set(key, value)
              else next.delete(key)
            })
            return next
          })
        }
      />
      <LoadState query={sales} title="International sales unavailable">
        {sales.data && <InternationalResults data={sales.data} bucket={bucket} />}
      </LoadState>
    </>
  )
}

function SalesFilters({
  period,
  coverage,
  country,
  bucket,
  countries,
  onChange,
}: {
  period: Period
  coverage: Period
  country: string
  bucket: string
  countries: string[]
  onChange: (changes: Record<string, string>) => void
}) {
  const [dates, setDates] = useState(period)
  const [open, setOpen] = useState(false)
  return (
    <div className="scope-toolbar sales-scope" aria-label="International sales filters">
      <Button
        type="button"
        size="small"
        aria-label="Change international sales dates"
        onClick={() => {
          setDates(period)
          setOpen(true)
        }}
      >
        <CalendarDays size={16} /> {prettyDate(period.start)} – {prettyDate(period.end)}
      </Button>
      <label className="form-field">
        Country
        <select value={country} onChange={(e) => onChange({ country: e.target.value })}>
          <option value="">All countries</option>
          {countries.map((code) => (
            <option key={code} value={code}>
              {countriesInEnglish.of(code) ?? code}
            </option>
          ))}
        </select>
      </label>
      <label className="form-field">
        Time interval
        <select value={bucket} onChange={(e) => onChange({ bucket: e.target.value })}>
          {['day', 'week', 'month', 'quarter', 'year'].map((value) => (
            <option key={value} value={value}>
              {value[0].toUpperCase() + value.slice(1)}
            </option>
          ))}
        </select>
      </label>
      <Modal
        open={open}
        onOpenChange={setOpen}
        title="International sales dates"
        description="Select UTC purchase dates within the imported source coverage."
      >
        <form
          className="sales-date-form"
          onSubmit={(event) => {
            event.preventDefault()
            onChange(dates)
            setOpen(false)
          }}
        >
          <label className="form-field">
            From
            <input
              type="date"
              min={coverage.start}
              max={dates.end}
              required
              value={dates.start}
              onChange={(event) => setDates({ ...dates, start: event.target.value })}
            />
          </label>
          <label className="form-field">
            To
            <input
              type="date"
              min={dates.start}
              max={coverage.end}
              required
              value={dates.end}
              onChange={(event) => setDates({ ...dates, end: event.target.value })}
            />
          </label>
          <Button type="submit" size="small" variant="default">
            Apply dates
          </Button>
          <Button type="button" size="small" onClick={() => setDates(coverage)}>
            Full history
          </Button>
        </form>
      </Modal>
    </div>
  )
}

function InternationalResults({ data, bucket }: { data: Sales; bucket: string }) {
  const [, setParams] = useSearchParams()
  const { summary, trend, source, period } = data
  const selectCountry = useCallback(
    (code: string) =>
      setParams((previous) => {
        const row = data.countries.find((entry) => entry.code === code)
        if (!row) return previous
        const next = new URLSearchParams(previous)
        if (next.get('country') === row.country) next.delete('country')
        else next.set('country', row.country)
        return next
      }),
    [data.countries, setParams],
  )
  const chart = trend.slice(-180)
  const labels = chart.map(({ date }) =>
    bucket === 'month'
      ? shortMonth.format(new Date(date))
      : bucket === 'year'
        ? date.slice(0, 4)
        : prettyDate(date),
  )
  return (
    <>
      <MetricStrip
        metrics={[
          {
            label: 'Merchandise sales',
            value: usd(summary.sales),
            note: 'After discounts',
            values: trend.slice(-15).map(({ sales }) => sales),
            icon: Banknote,
          },
          {
            label: 'Orders placed',
            value: numeric(summary.orders),
            note: numeric(summary.buyers) + ' distinct buyers',
            values: trend.slice(-15).map(({ orders }) => orders),
            icon: Package,
          },
          {
            label: 'Gross merchandise profit',
            value: usd(summary.gross_profit),
            note: percent(summary.gross_margin) + ' margin before refunds',
            values: trend.slice(-15).map(({ gross_profit }) => gross_profit),
            icon: ChartNoAxesCombined,
          },
          {
            label: 'Recorded refunds',
            value: usd(summary.refunds),
            note: numeric(summary.refund_count) + ' refund events',
            values: trend.slice(-15).map(({ refunds }) => refunds),
            icon: ReceiptText,
          },
        ]}
      />
      <div className="global-map-grid international-grid">
        <section className="panel market-trend">
          <header className="panel-header">
            <div>
              <h2>Merchandise over time</h2>
              <p>Sales after discounts and gross profit before refunds · USD</p>
            </div>
          </header>
          {chart.length ? (
            <Suspense fallback={null}>
              <Plot
                title="Merchandise sales and profit over time"
                labels={labels}
                currency="USD"
                traces={[
                  { label: 'Merchandise sales', values: chart.map(({ sales }) => sales) },
                  { label: 'Gross profit', values: chart.map(({ gross_profit }) => gross_profit) },
                ]}
              />
            </Suspense>
          ) : (
            <p className="workspace-note subtle">No matching orders.</p>
          )}
        </section>
        <section className="panel finance-bridge">
          <header className="panel-header">
            <div>
              <h2>Merchandise margin</h2>
              <p>Before tax, shipping, and refunds</p>
            </div>
          </header>
          <MarginBridge summary={summary} />
          {!!chart.length && (
            <Suspense fallback={<div className="skeleton compact-plot-skeleton" />}>
              <Plot
                compact
                title="Gross merchandise margin over time"
                unit="%"
                labels={labels}
                traces={[
                  {
                    label: 'Gross margin',
                    values: chart.map(({ sales, gross_profit }) =>
                      sales > 0 ? (100 * gross_profit) / sales : null,
                    ),
                  },
                ]}
              />
            </Suspense>
          )}
        </section>
      </div>
      <div className="global-map-grid">
        <WorldPanel
          title="Sales by country"
          hint="Customer country · Merchandise sales in USD · Logarithmic scale"
          values={data.countries.flatMap((row) =>
            row.code ? [{ code: row.code, name: row.name, value: row.sales }] : [],
          )}
          format={formatUSD}
          onSelect={selectCountry}
        />
        <WorkspaceTable
          title="Country performance"
          rows={data.countries}
          dataset={source}
          period={period}
          onRow={(row) => selectCountry(String(row.code))}
          actionLabel={(row) => 'Filter sales in ' + row.name}
          columns={[
            { key: 'name', label: 'Country' },
            { key: 'sales', label: 'Sales', format: usd },
            { key: 'orders', label: 'Orders', format: numeric },
          ]}
        />
      </div>
      <div className="sales-display-grid">
        <WorkspaceTable
          title="Category profitability"
          note="Recorded product costs use the catalog’s standard unit costs. Order-level refunds have no line allocation."
          rows={data.categories}
          dataset={source}
          period={period}
          columns={[
            { key: 'category', label: 'Category', format: human },
            { key: 'sales', label: 'Merchandise sales', format: usd },
            { key: 'units', label: 'Units', format: numeric },
            { key: 'cost', label: 'Standard cost', format: usd },
            { key: 'discounts', label: 'Discounts', format: usd },
            { key: 'gross_profit', label: 'Gross profit', format: usd },
            { key: 'gross_margin', label: 'Margin', format: percent },
          ]}
        />
        {data.categories.some(({ gross_margin }) => typeof gross_margin === 'number') && (
          <section className="panel">
            <header className="panel-header">
              <div>
                <h2>Discounts and gross margin</h2>
                <p>By category. Larger points represent more merchandise sales.</p>
              </div>
            </header>
            <Suspense fallback={<div className="skeleton compact-plot-skeleton" />}>
              <ProfitScatter categories={data.categories} currency="USD" />
            </Suspense>
          </section>
        )}
      </div>
      <div className="market-inspection-grid">
        <WorkspaceTable
          title="Payment attempts"
          note="Collected amounts include successful payment attempts. Refunds remain order-level cash movements."
          rows={data.payments}
          dataset={source}
          period={period}
          columns={[
            { key: 'method', label: 'Method', format: human },
            { key: 'succeeded', label: 'Successful attempts', format: numeric },
            { key: 'failed', label: 'Failed attempts', format: numeric },
            { key: 'collected', label: 'Collected', format: usd },
          ]}
        />
        <WorkspaceTable
          title="Order status"
          rows={data.statuses}
          dataset={source}
          period={period}
          columns={[
            { key: 'status', label: 'Recorded status', format: human },
            { key: 'orders', label: 'Orders', format: numeric },
          ]}
        />
      </div>
      <MetricStrip
        metrics={[
          {
            label: 'Cash after recorded refunds',
            value: usd(summary.net_receipts),
            note: 'Successful payments less refunds',
          },
          {
            label: 'Average merchandise order',
            value: usd(summary.average_order),
            note: 'Across non-cancelled orders',
          },
          {
            label: 'Shipping charged',
            value: usd(summary.shipping),
            note: 'On non-cancelled orders',
          },
          { label: 'Tax charged', value: usd(summary.tax), note: 'On non-cancelled orders' },
        ]}
      />
    </>
  )
}

const formatUSD = (value: number) => money(value, 'USD')
const shortMonth = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  year: '2-digit',
  timeZone: 'UTC',
})

function MarginBridge({ summary }: { summary: Row }) {
  const total = Number(summary.gross)
  const sales = Number(summary.sales)
  const profit = Number(summary.gross_profit)
  const bars = [
    { name: 'Gross merchandise', from: 0, to: total },
    { name: 'Discounts', from: total, to: sales },
    { name: 'Standard product cost', from: sales, to: profit },
    { name: 'Gross profit', from: 0, to: profit },
  ]
  const minimum = Math.min(total, sales, profit, 0)
  const scale = Math.max(total, sales, profit, 0) - minimum || 1
  return (
    <div className="margin-bridge">
      {bars.map(({ name, from, to }) => (
        <div className="bridge-row" key={name}>
          <div>
            <span>{name}</span>
            <strong>{usd(to - from)}</strong>
          </div>
          <span className="bridge-track" aria-hidden="true">
            <i
              data-negative={to < from}
              style={{
                left: (100 * (Math.min(from, to) - minimum)) / scale + '%',
                width: (100 * Math.abs(to - from)) / scale + '%',
              }}
            />
          </span>
        </div>
      ))}
    </div>
  )
}
