import { useLocation } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { datasetQuery, defaultDataset, type DatasetInfo } from '@/lib/api'

export function useActiveDataset() {
  return useQuery(datasetQuery(activeDatasetId(useLocation())))
}

export function provenanceLabel(dataset: DatasetInfo) {
  if (dataset.provenance === 'official') return 'Official statistics'
  if (dataset.provenance === 'synthetic') return 'Synthetic data'
  if (dataset.provenance === 'unverified') return 'Source unverified'
  return dataset.kind === 'historical' ? 'Real data' : 'Real data · Declared'
}

export const sourceRoutes = new Map([
  ['unctad', '/markets'],
  ['analytics-engineering', '/international'],
])
export const routeSources = new Map(
  Array.from(sourceRoutes, ([source, route]) => [route, source] as const),
)
export const datasetToolRoutes = new Set(['/assistant', '/scenarios', '/lineage'])
export const datasetNeutralRoutes = new Set([
  '/datasets',
  '/quality',
  '/settings',
  '/documentation',
  ...datasetToolRoutes,
])

export function activeDatasetId(location: { pathname: string; search: string }) {
  return (
    routeSources.get(location.pathname) ||
    new URLSearchParams(location.search).get('dataset') ||
    defaultDataset
  )
}

export function selectionSearch(id: string) {
  return id === defaultDataset ? '' : '?' + new URLSearchParams({ dataset: id }).toString()
}

export function datasetDestination(pathname: string, currentId: string, nextId: string) {
  const needsTransactionDashboard =
    sourceRoutes.has(currentId) && !datasetNeutralRoutes.has(pathname)
  return {
    pathname: datasetToolRoutes.has(pathname)
      ? pathname
      : (sourceRoutes.get(nextId) ?? (needsTransactionDashboard ? '/' : pathname)),
    search: selectionSearch(nextId),
    hash: '',
  }
}
