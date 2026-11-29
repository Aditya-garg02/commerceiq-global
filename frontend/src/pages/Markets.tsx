import { useQuery } from '@tanstack/react-query'
import {
  ArrowUpRight,
  CalendarRange,
  ChartNoAxesCombined,
  Download,
  Globe2,
  Layers3,
  LocateFixed,
  Plus,
  Trophy,
  X,
} from 'lucide-react'
import { lazy, Suspense, useCallback, useMemo, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { useOutletContext, useSearchParams } from 'react-router-dom'
import { PageState } from '@/components/PageState'
import { useActiveDataset } from '@/features/datasets/active'
import { GlobalHeading, MetricStrip, WorldPanel } from '@/features/workspace/GlobalPanels'
import { Composition } from '@/features/workspace/Composition'
import { LoadState } from '@/features/workspace/selection'
import { numeric, percent, WorkspaceTable } from '@/features/workspace/table'
import { request, type DatasetInfo } from '@/lib/api'
import { count, fixed, shortMoney } from '@/lib/format'

const Plot = lazy(() => import('@/features/workspace/Plot'))
const measures = {
  total_sales: 'Total e-commerce sales',
  domestic_sales: 'Domestic e-commerce sales',
  international_sales: 'International e-commerce sales',
  turnover_share: 'E-commerce share of turnover',
  domestic_share: 'Domestic share of turnover',
  international_share: 'International share of turnover',
} as const
type Metric = keyof typeof measures
type Economy = { code: string; iso2: string; iso3: string; name: string; region: string }
type Observation = {
  code: string
  year: number
  metric: Metric
  value: number
  note: string | null
}
type Market = { source: DatasetInfo; economies: Economy[]; observations: Observation[] }
const marketQuery = {
  queryKey: ['global-markets'],
  queryFn: ({ signal }: { signal: AbortSignal }) => request<Market>('/api/markets', signal),
  staleTime: 5 * 60_000,
}

export default function Markets() {
  const source = useActiveDataset()
  const query = useQuery({ ...marketQuery, enabled: source.data?.ready === true })
  return (
    <div className="page global-page markets-page">
      <GlobalHeading
        title="Global intelligence"
        description="Annual e-commerce statistics by economy."
        dataset={source.data}
      />
      <LoadState query={source} title="Market source unavailable">
        {source.data?.ready ? (
          <LoadState query={query} title="Market data unavailable">
            {query.data &&
              (query.data.observations.length ? (
                <MarketsWorkspace data={query.data} />
              ) : (
                <PageState
                  title="No comparable market observations"
                  description="The imported source does not contain observations for all enterprises and activities."
                />
              ))}
          </LoadState>
        ) : (
          <PageState
            title="Import UNCTAD statistics"
            description="From the backend directory, run python -m app.datasets.global_load unctad after applying migrations."
          />
        )}
      </LoadState>
    </div>
  )
}

function MarketsWorkspace({ data }: { data: Market }) {
  const [params, setParams] = useSearchParams()
  const reportingSlot = useOutletContext<HTMLDivElement | null>()
  const metrics = [...new Set(data.observations.map(({ metric }) => metric))]
  const requested = params.get('metric') as Metric | null
  const metric =
    requested && metrics.includes(requested)
      ? requested
      : metrics.includes('total_sales')
        ? 'total_sales'
        : metrics[0]
  const series = useMemo(
    () => data.observations.filter((point) => point.metric === metric),
    [data, metric],
  )
  const valuesByPeriod = useMemo(
    () => new Map(series.map((point) => [point.code + ':' + point.year, point])),
    [series],
  )
  const years = [...new Set(series.map(({ year }) => year))].sort((a, b) => b - a)
  const year = years.includes(Number(params.get('year'))) ? Number(params.get('year')) : years[0]
  const region = params.get('region') ?? ''
  const economyByCode = useMemo(
    () => new Map(data.economies.map((entry) => [entry.code, entry])),
    [data.economies],
  )
  const regions = [...new Set(data.economies.map(({ region }) => region))].sort()
  const isShare = metric.endsWith('share')
  const format = useCallback(
    (value: number) => (isShare ? fixed(value) + '%' : shortMoney(value * 1_000_000, 'USD')),
    [isShare],
  )
  const reported = useMemo(
    () =>
      series
        .filter(
          (point) =>
            point.year === year && (!region || economyByCode.get(point.code)?.region === region),
        )
        .map((point) => ({ ...point, name: economyByCode.get(point.code)!.name }))
        .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name)),
    [series, year, region, economyByCode],
  )
  const candidates = data.economies.filter((country) =>
    series.some((point) => point.code === country.code),
  )
  const chosen = (params.get('countries') ?? '')
    .split(',')
    .filter(
      (code, index, all) => candidates.some((c) => c.code === code) && all.indexOf(code) === index,
    )
    .slice(0, 5)
  const implicit = reported[0]?.code ?? ''
  const active =
    params.get('countries') === 'none' ? [] : chosen.length ? chosen : implicit ? [implicit] : []
  const changeQuery = (key: string, value: string) =>
    setParams((previous) => {
      const next = new URLSearchParams(previous)
      if (value) next.set(key, value)
      else next.delete(key)
      return next
    })
  const select = useCallback(
    (code: string) =>
      setParams((previous) => {
        const next = new URLSearchParams(previous)
        const items = (next.get('countries') ?? implicit)
          .split(',')
          .filter((item) => !!item && item !== 'none')
        next.set(
          'countries',
          [code, ...items.filter((item) => item !== code)].slice(0, 5).join(','),
        )
        return next
      }),
    [implicit, setParams],
  )
  const selected = active[0] ? economyByCode.get(active[0]) : undefined
  const viewed = selected && valuesByPeriod.get(selected.code + ':' + year)
  const prior = selected && valuesByPeriod.get(selected.code + ':' + (year - 1))
  const latestGrowth =
    viewed && prior && prior.value !== 0 && !isShare ? (viewed.value / prior.value - 1) * 100 : null
  const dates = Array.from(
    { length: years[0] - years[years.length - 1] + 1 },
    (_, index) => years[years.length - 1] + index,
  )
  const period = { start: year + '-01-01', end: year + '-12-31' }
  const metricLabel = measures[metric]
  const exportParams = new URLSearchParams({
    metric,
    year: String(year),
    countries: active.join(','),
  })
  const marketCoverage = { ...data.source, currency: isShare ? 'Percent' : 'USD' }
  const leads = reported.slice(0, 6)
  const observationsByYear = new Map(
    dates.map((date) => [
      date,
      series.filter(
        (point) =>
          point.year === date && (!region || economyByCode.get(point.code)?.region === region),
      ).length,
    ]),
  )
  const history = (code: string) =>
    dates.map((date) => valuesByPeriod.get(code + ':' + date)?.value ?? null)
  const currencyScale = isShare ? 1 : 1_000_000
  const reportingRegions = new Set(reported.map((point) => economyByCode.get(point.code)?.region))
  const contributions = isShare
    ? [
        {
          key: 'lower',
          label: 'Below 10%',
          tone: 1,
          value: reported.filter(({ value }) => value < 10).length,
        },
        {
          key: 'mid',
          label: '10% to below 20%',
          tone: 2,
          value: reported.filter(({ value }) => value >= 10 && value < 20).length,
        },
        {
          key: 'higher',
          label: '20% and above',
          tone: 0,
          value: reported.filter(({ value }) => value >= 20).length,
        },
      ]
    : [
        ...reported.slice(0, 4).map(({ code, name, value }) => ({ key: code, label: name, value })),
        {
          key: 'other',
          label: 'Other reporting economies',
          value: reported.slice(4).reduce((sum, point) => sum + point.value, 0),
        },
      ]
  const continentalCoverage = regions
    .map((name) => ({
      key: name,
      label: name,
      value: series.filter(
        (point) => point.year === year && economyByCode.get(point.code)?.region === name,
      ).length,
    }))
    .filter(({ value }) => value > 0)
  const withPrior = reported.filter(({ code }) =>
    valuesByPeriod.has(code + ':' + (year - 1)),
  ).length
  const historicalCodes =
    params.has('countries') && active.length ? active : leads.slice(0, 5).map(({ code }) => code)
  const yearField = (
    <label className="form-field command-year">
      Reporting year
      <select value={year} onChange={(event) => changeQuery('year', event.target.value)}>
        {years.map((value) => (
          <option value={value} key={value}>
            {value}
          </option>
        ))}
      </select>
    </label>
  )

  return (
    <>
      {reportingSlot && createPortal(yearField, reportingSlot)}
      <div className="scope-toolbar command-filters" aria-label="Market filters">
        <label className="form-field">
          Measure
          <select value={metric} onChange={(e) => changeQuery('metric', e.target.value)}>
            {metrics.map((key) => (
              <option value={key} key={key}>
                {measures[key]}
              </option>
            ))}
          </select>
        </label>
        {!reportingSlot && yearField}
        <label className="form-field">
          Continent
          <select value={region} onChange={(e) => changeQuery('region', e.target.value)}>
            <option value="">All continents</option>
            {regions.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
      </div>
      <MetricStrip
        metrics={[
          {
            label: 'Reporting economies',
            value: numeric(reported.length),
            note: `${year} · ${region || 'All continents'}`,
            values: [...observationsByYear.values()],
            icon: Globe2,
            definition: 'Economies publishing an observation for this measure, year and continent.',
          },
          {
            label: 'Leading economy',
            value: reported[0] ? (economyByCode.get(reported[0].code)?.iso3 ?? '—') : '—',
            note: reported[0]?.name ?? 'No reported values',
            icon: Trophy,
          },
          {
            label: 'Leading value',
            value: reported[0] ? format(reported[0].value) : '—',
            note: isShare ? '% of turnover' : 'Current USD',
            values: reported[0] ? history(reported[0].code) : undefined,
            icon: ChartNoAxesCombined,
            definition: 'Highest published value for the active reporting scope.',
          },
          {
            label: 'Annual change',
            value:
              latestGrowth == null ? '—' : (latestGrowth > 0 ? '+' : '') + percent(latestGrowth),
            note: isShare
              ? 'Available for sales measures'
              : (selected?.name ?? 'Select an economy') + ' · vs. ' + (year - 1),
            direction: latestGrowth ? (latestGrowth > 0 ? 'up' : 'down') : undefined,
            icon: LocateFixed,
            definition:
              'Year-over-year change for the focused economy. A prior reported, nonzero sales value is required.',
          },
          {
            label: 'Continents reporting',
            value: numeric(reportingRegions.size),
            note: 'In current selection',
            icon: Layers3,
          },
          {
            label: 'Available years',
            value: years[years.length - 1] + '–' + years[0],
            note: numeric(years.length) + ' reporting years',
            icon: CalendarRange,
          },
        ]}
      />
      <div className="market-command-grid">
        <div className="market-command-side command-left">
          <section className="panel market-focus">
            <header className="panel-header">
              <div>
                <h2>Market trend</h2>
                <p>{selected?.name ?? 'Select an economy'}</p>
              </div>
            </header>
            {selected ? (
              <Suspense
                fallback={
                  <div
                    className="skeleton market-plot-skeleton"
                    aria-label="Loading market trend"
                  />
                }
              >
                <Plot
                  compact
                  appearance="command"
                  title="Selected economy trend"
                  labels={dates.map(String)}
                  traces={[
                    {
                      label: selected.name,
                      values: history(selected.code).map((value) =>
                        value == null ? null : value * currencyScale,
                      ),
                    },
                  ]}
                  currency={isShare ? undefined : 'USD'}
                  unit={isShare ? '%' : undefined}
                />
              </Suspense>
            ) : (
              <p className="workspace-note subtle">
                Select an economy on the map or in the ranking.
              </p>
            )}
          </section>
          <Composition
            title={isShare ? 'Turnover distribution' : 'Sales contribution'}
            hint={
              isShare
                ? 'Economies by reported turnover share'
                : 'Share of the published values shown'
            }
            slices={contributions}
            format={isShare ? numeric : format}
            onSelect={
              isShare
                ? undefined
                : (key) => {
                    if (key !== 'other') select(key)
                  }
            }
          />
          <Composition
            title="Continental coverage"
            hint={'Reporting economies by continent · ' + year}
            slices={continentalCoverage}
            format={numeric}
            onSelect={(name) => changeQuery('region', name === region ? '' : name)}
          />
        </div>
        <div className="command-center">
          <WorldPanel
            digital
            title="World market map"
            hint={`${metricLabel} · ${year} · ${isShare ? 'Linear' : 'Logarithmic'} scale`}
            values={reported}
            format={format}
            onSelect={select}
            scale={isShare ? 'linear' : 'log'}
            selected={selected?.code}
            outlook={
              <dl className="command-map-outlook" aria-label="Selected economy statistics">
                <div>
                  <dt>Focused economy</dt>
                  <dd title={selected?.name}>{selected?.iso3 ?? '—'}</dd>
                </div>
                <div>
                  <dt>Reported value</dt>
                  <dd>{viewed ? format(viewed.value) : '—'}</dd>
                </div>
                <div>
                  <dt>Year-on-year</dt>
                  <dd
                    data-trend={latestGrowth == null ? undefined : latestGrowth < 0 ? 'down' : 'up'}
                  >
                    {latestGrowth == null
                      ? '—'
                      : (latestGrowth > 0 ? '+' : '') + percent(latestGrowth)}
                  </dd>
                </div>
              </dl>
            }
          />
          <div
            className="panel command-coverage"
            role="group"
            aria-label="Filter reporting coverage by continent"
          >
            <button type="button" aria-pressed={!region} onClick={() => changeQuery('region', '')}>
              <Globe2 size={13} aria-hidden="true" />
              <span>All continents</span>
              <strong>
                {count(continentalCoverage.reduce((total, item) => total + item.value, 0))}
              </strong>
            </button>
            {continentalCoverage.map(({ key, value }) => (
              <button
                type="button"
                key={key}
                aria-pressed={region === key}
                onClick={() => changeQuery('region', region === key ? '' : key)}
              >
                <span>{key}</span>
                <strong>{count(value)}</strong>
              </button>
            ))}
          </div>
          <MarketHeatmap
            years={dates}
            selectedYear={year}
            rows={historicalCodes.map((code) => ({
              name: economyByCode.get(code)!.name,
              code,
              values: history(code),
            }))}
            format={format}
            selectYear={(value) => changeQuery('year', String(value))}
            selectEconomy={select}
          />
        </div>
        <div className="command-right">
          <section className="panel market-rank">
            <header className="panel-header">
              <div>
                <h2>Leading economies</h2>
                <p>
                  {year} · {region || 'All continents'}
                </p>
              </div>
            </header>
            <ol className="market-leaders">
              {leads.map((item, i) => (
                <li key={item.code}>
                  <button
                    type="button"
                    onClick={() => select(item.code)}
                    aria-label={'Inspect ' + item.name}
                    aria-pressed={selected?.code === item.code}
                  >
                    <span className="market-rank-index">{String(i + 1).padStart(2, '0')}</span>
                    <span className="market-rank-label">
                      <strong>{item.name}</strong>
                      <span className="market-rank-track" aria-hidden="true">
                        <i
                          style={{
                            width:
                              reported[0].value > 0
                                ? (item.value / reported[0].value) * 100 + '%'
                                : '0%',
                          }}
                        />
                      </span>
                    </span>
                    <span className="market-rank-value">{format(item.value)}</span>
                  </button>
                </li>
              ))}
            </ol>
            {!leads.length && (
              <p className="workspace-note subtle">
                No observations were published for this selection.
              </p>
            )}
          </section>
          <section className="panel command-observations">
            <header className="panel-header">
              <div>
                <h2>Official country statistics</h2>
                <p>
                  {year} · {isShare ? 'Turnover share' : 'Current USD'}
                </p>
              </div>
            </header>
            {leads.length ? (
              <div className="table-overflow">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Economy</th>
                      <th scope="col">Reported</th>
                      <th scope="col">Year-on-year</th>
                    </tr>
                  </thead>
                  <tbody>
                    {leads.slice(0, 5).map(({ code, name, value }) => {
                      const previous = valuesByPeriod.get(code + ':' + (year - 1))?.value
                      const delta =
                        previous == null
                          ? null
                          : isShare
                            ? value - previous
                            : previous === 0
                              ? null
                              : (value / previous - 1) * 100
                      return (
                        <tr key={code}>
                          <th scope="row">
                            <button
                              type="button"
                              onClick={() => select(code)}
                              title={name}
                              aria-label={'View official statistics for ' + name}
                            >
                              {economyByCode.get(code)?.iso3 ?? name}
                            </button>
                          </th>
                          <td>{format(value)}</td>
                          <td
                            data-trend={
                              delta == null || delta === 0 ? undefined : delta < 0 ? 'down' : 'up'
                            }
                          >
                            {delta == null
                              ? '—'
                              : (delta > 0 ? '+' : '') + fixed(delta) + (isShare ? ' pp' : '%')}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="workspace-note subtle">No published observations in this scope.</p>
            )}
          </section>
          <Composition
            title="Reporting continuity"
            hint={'Availability of a matching ' + (year - 1) + ' observation'}
            slices={[
              { key: 'comparable', label: 'Prior year available', tone: 1, value: withPrior },
              {
                key: 'new',
                label: 'Prior year unavailable',
                tone: 4,
                value: reported.length - withPrior,
              },
            ]}
            format={numeric}
          />
        </div>
      </div>
      <div className="market-inspection-grid">
        <section className="panel market-trend">
          <header className="panel-header">
            <div>
              <h2>Economy comparison</h2>
              <p>
                {metricLabel} · {isShare ? '% of turnover' : 'Current USD'}
              </p>
            </div>
            {!!active.length && (
              <div className="market-export-tools">
                <a
                  className="button button-outline button-small"
                  href={'/api/markets/export/pdf?' + exportParams}
                  download
                >
                  <Download size={13} /> PDF
                </a>
                <a
                  className="button button-outline button-small"
                  href={'/api/markets/export/xlsx?' + exportParams}
                  download
                >
                  Excel
                </a>
              </div>
            )}
          </header>
          <div className="market-comparison-tools">
            <label className="form-field">
              Add an economy
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) select(e.target.value)
                }}
              >
                <option value="">Select an economy</option>
                {candidates
                  .filter(({ code }) => !active.includes(code))
                  .map(({ code, name }) => (
                    <option key={code} value={code}>
                      {name}
                    </option>
                  ))}
              </select>
            </label>
            <div className="market-pills" aria-label="Selected economies">
              {active.map((code) => (
                <button
                  type="button"
                  key={code}
                  className="market-pill"
                  aria-label={'Remove ' + economyByCode.get(code)?.name}
                  onClick={() =>
                    changeQuery(
                      'countries',
                      active.filter((item) => item !== code).join(',') || 'none',
                    )
                  }
                >
                  {economyByCode.get(code)?.name}
                  <X size={13} />
                </button>
              ))}
            </div>
          </div>
          {active.length ? (
            <Suspense fallback={null}>
              <Plot
                appearance="command"
                title="Historical market comparison"
                labels={dates.map(String)}
                currency={isShare ? undefined : 'USD'}
                unit={isShare ? '%' : undefined}
                traces={active.map((code) => ({
                  label: economyByCode.get(code)!.name,
                  values: dates.map((periodYear) => {
                    const point = valuesByPeriod.get(code + ':' + periodYear)
                    return point ? point.value * (isShare ? 1 : 1_000_000) : null
                  }),
                }))}
              />
            </Suspense>
          ) : (
            <p className="workspace-note subtle">
              <Plus size={14} /> Select an economy to compare annual observations.
            </p>
          )}
        </section>
        <section className="panel market-detail">
          <header className="panel-header">
            <div>
              <h2>{selected?.name ?? 'Economy detail'}</h2>
              <p>
                {year}
                {selected && ' · ' + selected.region}
              </p>
            </div>
          </header>
          <dl className="market-detail-list">
            <div>
              <dt>{metricLabel}</dt>
              <dd>{viewed ? format(viewed.value) : 'Unavailable'}</dd>
            </div>
            <div>
              <dt>Rank in selection</dt>
              <dd>
                {selected && reported.some((item) => item.code === selected.code)
                  ? '#' + (reported.findIndex((item) => item.code === selected.code) + 1)
                  : '—'}
              </dd>
            </div>
            {!isShare && (
              <div>
                <dt>Change from {year - 1}</dt>
                <dd>
                  {latestGrowth === null ? (
                    'Unavailable'
                  ) : (
                    <>
                      <ArrowUpRight size={14} /> {percent(latestGrowth)}
                    </>
                  )}
                </dd>
              </div>
            )}
            {selected &&
              data.observations
                .filter(
                  (p) =>
                    p.code === selected.code &&
                    p.year === year &&
                    (p.metric === 'domestic_sales' || p.metric === 'international_sales') &&
                    p.metric !== metric,
                )
                .map((p) => (
                  <div key={p.metric}>
                    <dt>{measures[p.metric]}</dt>
                    <dd>{shortMoney(p.value * 1_000_000, 'USD')}</dd>
                  </div>
                ))}
          </dl>
          {viewed?.note && <p className="workspace-note subtle">{viewed.note}</p>}
          <a
            className="market-source-link text-link"
            href="https://unctadstat.unctad.org/datacentre/dataviewer/US.ECommerceTotal"
            target="_blank"
            rel="noreferrer"
          >
            View source methodology <ArrowUpRight size={14} />
          </a>
        </section>
      </div>
      <WorkspaceTable
        title="Economy rankings"
        note={
          'All enterprises and available activities · ' +
          (isShare ? 'Percent of turnover' : 'USD millions at current prices')
        }
        columns={[
          { key: 'rank', label: 'Rank', format: numeric },
          { key: 'name', label: 'Economy' },
          { key: 'iso3', label: 'ISO code' },
          { key: 'year', label: 'Year' },
          {
            key: 'value',
            label: isShare ? 'Turnover share (%)' : 'USD millions',
            format: (v) => (typeof v === 'number' ? (isShare ? percent(v) : fixed(v)) : '—'),
          },
          { key: 'note', label: 'Source note' },
        ]}
        rows={reported.map((row, i) => ({
          ...row,
          rank: i + 1,
          iso3: economyByCode.get(row.code)?.iso3 ?? row.code,
        }))}
        dataset={marketCoverage}
        period={period}
        onRow={(row) => select(String(row.code))}
        actionLabel={(row) => 'Compare ' + row.name}
      />
    </>
  )
}

function MarketHeatmap({
  years,
  selectedYear,
  rows,
  format,
  selectYear,
  selectEconomy,
}: {
  years: number[]
  selectedYear: number
  rows: { name: string; code: string; values: (number | null)[] }[]
  format: (value: number) => string
  selectYear: (year: number) => void
  selectEconomy: (code: string) => void
}) {
  const [fullHistory, setFullHistory] = useState(false)
  const end = fullHistory
    ? years.length
    : Math.max(Math.min(8, years.length), years.indexOf(selectedYear) + 1)
  const start = fullHistory ? 0 : Math.max(0, end - 8)
  const visibleYears = years.slice(start, end)
  return (
    <section className="panel market-heatmap">
      <header className="panel-header">
        <div>
          <h2>Reporting history</h2>
          <p>Intensity is relative to each economy. Hatched cells are unavailable.</p>
        </div>
        {years.length > 8 && (
          <button
            className="button button-outline button-small command-heatmap-range"
            type="button"
            aria-pressed={fullHistory}
            onClick={() => setFullHistory(!fullHistory)}
          >
            {fullHistory ? 'Compact view' : 'All years'}
          </button>
        )}
      </header>
      {rows.length ? (
        <div
          className="table-overflow retention-scroll"
          tabIndex={0}
          aria-label="Market reporting history"
        >
          <table className="retention-matrix">
            <thead>
              <tr>
                <th scope="col">Economy</th>
                {visibleYears.map((year) => (
                  <th scope="col" key={year} data-current-year={year === selectedYear}>
                    {year}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ code, name, values }) => {
                const peak = Math.max(1, ...values.map((value) => value ?? 0))
                return (
                  <tr key={code}>
                    <th scope="row">
                      <button
                        type="button"
                        className="text-link"
                        title={name}
                        onClick={() => selectEconomy(code)}
                      >
                        {name}
                      </button>
                    </th>
                    {values.slice(start, end).map((value, index) => (
                      <td
                        key={visibleYears[index]}
                        className={value == null ? 'retention-unavailable' : 'retention-observed'}
                        style={
                          {
                            '--retention-strength':
                              value == null ? 0 : Math.sqrt(Math.max(0, value) / peak),
                          } as CSSProperties
                        }
                      >
                        {value == null ? (
                          <span aria-label="Unavailable">—</span>
                        ) : (
                          <button
                            type="button"
                            className="retention-cell"
                            title={name + ' · ' + visibleYears[index] + ' · ' + format(value)}
                            onClick={() => selectYear(visibleYears[index])}
                          >
                            {format(value)}
                          </button>
                        )}
                      </td>
                    ))}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="workspace-note subtle">No reporting history for this selection.</p>
      )}
    </section>
  )
}
