import { useQuery } from '@tanstack/react-query'
import { type ReactNode } from 'react'
import { DashboardSkeleton, PageState } from '@/components/PageState'
import { FilterToolbar, useDashboardFilters } from '@/features/dashboard/filters'
import { useActiveDataset } from '@/features/datasets/active'
import { ProvenanceBadge } from '@/features/datasets/Source'
import { prettyDate } from '@/lib/format'
import type { DatasetInfo, Filters } from '@/lib/api'

export function WorkspaceHeading({
  title,
  description,
  dataset,
  filters,
  update,
}: {
  title: string
  description: string
  dataset?: DatasetInfo
  filters: Filters
  update: (updates: Filters) => void
}) {
  return (
    <section className="page-heading">
      <div>
        {dataset && (
          <div className="page-context">
            <ProvenanceBadge dataset={dataset} />
            <strong>{dataset.name}</strong>
            {dataset.coverage && <span>Data through {prettyDate(dataset.coverage.end)}</span>}
          </div>
        )}
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {dataset?.coverage && (
        <FilterToolbar
          key={dataset.id}
          coverage={dataset.coverage}
          dataset={dataset}
          filters={filters}
          update={update}
        />
      )}
    </section>
  )
}

export function useWorkspace() {
  const dataset = useActiveDataset()
  const scope = useDashboardFilters()
  return { dataset, ...scope }
}

export function LoadState({
  query,
  title,
  children,
}: {
  query: Pick<
    ReturnType<typeof useQuery<unknown, Error>>,
    'isPending' | 'isError' | 'error' | 'refetch'
  >
  title: string
  children: ReactNode
}) {
  if (query.isError) return <PageState title={title} error={query.error} retry={query.refetch} />
  if (query.isPending) return <DashboardSkeleton />
  return children
}
