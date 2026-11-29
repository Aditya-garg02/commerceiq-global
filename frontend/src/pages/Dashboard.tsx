import { useQuery } from '@tanstack/react-query'
import { ArrowUpRight, CalendarDays, CheckCircle2, MapPin, Sparkles, X } from 'lucide-react'
import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { DashboardSkeleton, PageState } from '@/components/PageState'
import { Button } from '@/components/ui/button'
import {
  CustomerAndDelivery,
  DashboardExports,
  RegionPanel,
} from '@/features/dashboard/DetailPanels'
import { FilterToolbar, useDashboardFilters } from '@/features/dashboard/filters'
import { deriveInsights } from '@/features/dashboard/insights'
import {
  CategoriesPanel,
  KPIs,
  OrderMix,
  SecondaryMetrics,
  TrendPanel,
} from '@/features/dashboard/OverviewPanels'
import { ProductTable } from '@/features/dashboard/ProductTable'
import { ProvenanceBadge } from '@/features/datasets/Source'
import { useActiveDataset } from '@/features/datasets/active'
import { Composition } from '@/features/workspace/Composition'
import { dashboardQuery, type FilterKey, type TrendKey } from '@/lib/api'
import { prettyDate, shortMoney, words } from '@/lib/format'

const BrazilMap = lazy(() => import('@/features/workspace/BrazilMap'))
const Plot = lazy(() => import('@/features/workspace/Plot'))
const Treemap = lazy(() => import('@/features/workspace/Treemap'))

export default function Dashboard() {
  const { filters, update } = useDashboardFilters()
  const location = useLocation()
  const dataset = useActiveDataset()
  const coverage = dataset.data?.snapshot?.profile.coverage
  const dashboard = useQuery({ ...dashboardQuery(filters), enabled: !!coverage })
  const data = dashboard.data
  const [metric, setMetric] = useState<TrendKey>('sales')
  const [inspect, setInspect] = useState(false)
  const [toast, setToast] = useState(false)
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(false), 4000)
    return () => clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    if (data && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView()
  }, [data, location.hash])

  function inspectMetric(key: TrendKey) {
    setMetric(key)
    setInspect(true)
  }

  const onFilter = (key: FilterKey, value: string) =>
    update({ [key]: filters[key] === value ? '' : value })
  const date = data?.period ?? coverage
  const insight = data && deriveInsights(data)[0]
  const showFootprint = data && ['olist', 'modern'].includes(data.dataset) && data.states.length > 0
  const categorySlices =
    data?.categories
      .slice(0, 6)
      .map(({ key, label, sales }) => ({ key, label: words(label), value: sales })) ?? []

  return (
    <div className="page executive-page">
      <section className="page-heading dashboard-heading">
        <div className="intro">
          <div className="page-context">
            {dataset.data && (
              <>
                <ProvenanceBadge dataset={dataset.data} />
                <strong>{dataset.data.name}</strong>
                {coverage && <span>Data through {prettyDate(coverage.end)}</span>}
              </>
            )}
          </div>
          <h1>Executive dashboard</h1>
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
      {dataset.isError ? (
        <PageState title="Workspace unavailable" error={dataset.error} retry={dataset.refetch} />
      ) : dataset.isPending ? (
        <DashboardSkeleton />
      ) : !coverage ? (
        <PageState title="This dataset is awaiting records" />
      ) : dashboard.isError ? (
        <PageState
          title="Dashboard could not load"
          error={dashboard.error}
          retry={dashboard.refetch}
        />
      ) : !data ? (
        <DashboardSkeleton />
      ) : (
        <>
          <div className="section-heading">
            <div>
              <h2>Performance overview</h2>
              <span className="period-summary">
                <CalendarDays size={14} />
                {prettyDate(date!.start)} – {prettyDate(date!.end)}
              </span>
            </div>
            <DashboardExports data={data} onDownload={() => setToast(true)} />
          </div>
          <KPIs data={data} onSelect={inspectMetric} />
          <div className="dashboard-split executive-bento">
            <TrendPanel
              data={data}
              metric={metric}
              onSelect={setMetric}
              inspect={inspect}
              setInspect={setInspect}
              onDownload={() => setToast(true)}
            />
            <Composition
              title="Category contribution"
              hint="Share of delivered sales among the six leading categories"
              slices={categorySlices}
              format={(value) => shortMoney(value, data.currency)}
              onSelect={(key) => onFilter('category', key)}
            />
          </div>
          <div className="dashboard-split executive-map-row">
            {showFootprint && (
              <section className="panel executive-regions">
                <header className="panel-header">
                  <div>
                    <h2>Market footprint</h2>
                    <p>Product sales by state · Brazil</p>
                  </div>
                  <span className="panel-mark">
                    <MapPin size={17} />
                  </span>
                </header>
                <Suspense
                  fallback={
                    <div
                      className="skeleton brazil-map-compact"
                      role="status"
                      aria-label="Loading Brazil map"
                    />
                  }
                >
                  <BrazilMap
                    compact
                    currency={data.currency}
                    values={data.states.map(({ state, sales }) => ({ name: state, value: sales }))}
                    onState={(state) => {
                      if (data.states.some((row) => row.state === state)) onFilter('state', state)
                    }}
                  />
                </Suspense>
                <div className="executive-map-foot">
                  {data.states.slice(0, 3).map(({ state, sales }) => (
                    <button
                      type="button"
                      key={state}
                      onClick={() => onFilter('state', state)}
                      aria-label={'Filter market footprint by ' + state}
                    >
                      <strong>{state}</strong>
                      <span>{shortMoney(sales, data.currency)}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}
            <RegionPanel data={data} onFilter={(state) => onFilter('state', state)} />
            {!showFootprint && <CategoriesPanel data={data} onFilter={onFilter} />}
          </div>
          {insight && (
            <Link className="insight-strip" to={{ pathname: '/insights', search: location.search }}>
              <span className="insight-icon">
                <Sparkles size={19} />
              </span>
              <div>
                <strong>{insight.title}</strong>
                <p>{insight.context}</p>
              </div>
              <span className="insight-link">
                View insights <ArrowUpRight size={16} />
              </span>
            </Link>
          )}
          <div className="dashboard-split executive-breakdown">
            <section className="panel">
              <header className="panel-header">
                <div>
                  <h2>Buyer acquisition and repeat purchases</h2>
                  <p>New and returning delivered buyers in each observed period</p>
                </div>
              </header>
              <Suspense fallback={<div className="skeleton compact-plot-skeleton" />}>
                <Plot
                  title="New and returning buyer history"
                  labels={data.trend.map(({ date }) => prettyDate(date))}
                  traces={[
                    {
                      label: 'New buyers',
                      values: data.trend.map(({ new_buyers }) => new_buyers),
                      type: 'bar',
                    },
                    {
                      label: 'Returning buyers',
                      values: data.trend.map(({ returning_buyers }) => returning_buyers),
                      type: 'bar',
                    },
                  ]}
                />
              </Suspense>
            </section>
            <OrderMix data={data} onFilter={onFilter} />
          </div>
          <CustomerAndDelivery data={data} onSelect={inspectMetric} />
          <SecondaryMetrics data={data} onSelect={inspectMetric} />
          {showFootprint && (
            <div className="dashboard-split executive-map-row">
              {data.products.some(({ sales }) => sales > 0) && (
                <section className="panel">
                  <header className="panel-header">
                    <div>
                      <h2>Product revenue treemap</h2>
                      <p>Area represents delivered sales among the products shown.</p>
                    </div>
                  </header>
                  <Suspense fallback={<div className="skeleton compact-plot-skeleton" />}>
                    <Treemap
                      title="Leading products by delivered sales"
                      items={data.products.map(({ id, category, sales }) => ({
                        key: id,
                        label: words(category) + ' · ' + id.slice(0, 6),
                        value: sales,
                      }))}
                      currency={data.currency}
                      onSelect={(id) => onFilter('product', id)}
                    />
                  </Suspense>
                </section>
              )}
              <CategoriesPanel data={data} onFilter={onFilter} />
            </div>
          )}
          <ProductTable
            currency={data.currency}
            products={data.products}
            onFilter={(id) => onFilter('product', id)}
          />
        </>
      )}
      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={18} /> CSV download started
          <Button
            size="icon"
            variant="ghost"
            aria-label="Dismiss notification"
            onClick={() => setToast(false)}
          >
            <X size={16} />
          </Button>
        </div>
      )}
    </div>
  )
}
