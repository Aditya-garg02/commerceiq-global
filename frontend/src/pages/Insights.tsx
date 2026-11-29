import { useQuery } from '@tanstack/react-query'
import { Sparkles } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { DashboardSkeleton, PageState } from '@/components/PageState'
import { FilterToolbar, useDashboardFilters } from '@/features/dashboard/filters'
import { deriveInsights } from '@/features/dashboard/insights'
import { ProvenanceBadge } from '@/features/datasets/Source'
import { useActiveDataset } from '@/features/datasets/active'
import { dashboardQuery } from '@/lib/api'
import { prettyDate } from '@/lib/format'

export default function Insights() {
  const { filters, update } = useDashboardFilters()
  const location = useLocation()
  const dataset = useActiveDataset()
  const coverage = dataset.data?.snapshot?.profile.coverage
  const dashboard = useQuery({ ...dashboardQuery(filters), enabled: !!coverage })
  const data = dashboard.data
  const insights = data ? deriveInsights(data) : []
  return (
    <div className="page">
      <section className="page-heading">
        <div>
          <h1>Business insights</h1>
          <p>Rules applied to the selected orders and line items.</p>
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
      ) : dashboard.isError ? (
        <PageState title="Insights unavailable" error={dashboard.error} retry={dashboard.refetch} />
      ) : dataset.isPending || (coverage && !data) ? (
        <DashboardSkeleton />
      ) : !data ? (
        <PageState title="No imported snapshot" />
      ) : (
        <>
          <p className="subtle">
            {dataset.data && <ProvenanceBadge dataset={dataset.data} />} {dataset.data?.name} ·{' '}
            {prettyDate(data.period.start)} – {prettyDate(data.period.end)}
          </p>
          {data.comparison && (
            <p className="subtle">
              Comparison period · {prettyDate(data.comparison.start)} –{' '}
              {prettyDate(data.comparison.end)}
            </p>
          )}
          <div className="insight-grid">
            {insights.map(({ title, context, action, section }) => (
              <article key={title} className="panel insight-card">
                <span className="insight-icon">
                  <Sparkles size={19} />
                </span>
                <h2>{title}</h2>
                <p>{context}</p>
                <p>{action}</p>
                <Link
                  className="text-link"
                  to={{ pathname: '/', search: location.search, hash: '#' + section }}
                >
                  View supporting dashboard data
                </Link>
              </article>
            ))}
            {!insights.length && (
              <div className="panel page-state">
                <h2>No insights for this selection</h2>
                <p>Adjust the filters to include delivered sales or recorded cancellations.</p>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
