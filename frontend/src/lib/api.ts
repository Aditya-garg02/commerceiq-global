import { queryOptions } from '@tanstack/react-query'

export type Period = { start: string; end: string }
export const defaultDataset = 'olist'
export type FilterKey = 'status' | 'state' | 'category' | 'seller' | 'payment' | 'product'
export type Filters = Partial<Period & Record<FilterKey | 'dataset', string>>
export const filterKeys: FilterKey[] = [
  'category',
  'state',
  'status',
  'payment',
  'seller',
  'product',
]
export type Metrics = {
  sales: number
  orders: number
  customers: number
  aov: number | null
  units: number
  repeat_rate: number | null
  review_score: number | null
  cancellation_rate: number | null
  delivery_days: number | null
  retention_rate: number | null
  new_buyers: number
  returning_buyers: number
  on_time_rate: number | null
}
export type TrendKey = keyof Metrics
export type DashboardMetrics = Metrics & {
  prior_buyers: number | null
  retained_buyers: number | null
  on_time_deliveries: number
  late_deliveries: number
}
export type Trend = DashboardMetrics & { date: string }
export type Dashboard = {
  currency: string
  dataset: string
  provenance: Provenance
  period: Period
  comparison: Period | null
  bucket: 'day' | 'week' | 'month'
  current: DashboardMetrics
  previous: DashboardMetrics | null
  trend: Trend[]
  comparison_trend: Trend[] | null
  categories: { key: string; label: string; sales: number; units: number }[]
  states: { state: string; sales: number; orders: number }[]
  statuses: { status: string; orders: number }[]
  products: { id: string; category: string; category_key: string; sales: number; units: number }[]
}
export type Provenance = 'real' | 'synthetic' | 'unverified' | 'official'
export type DatasetInfo = {
  id: string
  currency: string
  name: string
  kind: 'historical' | 'synthetic' | 'custom' | 'market' | 'international'
  provenance: Provenance
  source: string
  capabilities: Record<string, boolean>
  metadata: {
    seed?: number
    generator_version?: number
    filename?: string
    worksheet?: string
    annual?: boolean
    countries?: string[]
  }
  coverage: Period | null
  imported_at: string | null
  record_count: number | null
  ready: boolean
}
export type Dataset = DatasetInfo & {
  snapshot: null | {
    imported_at: string
    fingerprint: string
    profile: {
      coverage: Period
      order_statuses: Record<string, number>
      quality_notes: Record<string, number>
      files: Record<
        string,
        {
          filename: string
          rows: number
          duplicate_rows: number
          sha256: string
          key: string[]
          relationships: { column: string; table: string; target: string; orphans: number }[]
          columns: {
            name: string
            source: string
            type: string
            nullable: boolean
            missing: number
          }[]
        }
      >
    }
  }
}
export type FilterOptions = {
  categories: { value: string; label: string }[]
  states: string[]
  statuses: string[]
  payments: string[]
}
export type Seller = { value: string; city: string; state: string }

export async function request<T>(route: string, signal?: AbortSignal, body?: FormData): Promise<T> {
  const response = await fetch(route, {
    signal,
    headers: { Accept: 'application/json' },
    method: body ? 'POST' : 'GET',
    body,
  })
  return readResponse<T>(route, response)
}

export async function sendJson<T>(route: string, payload?: unknown): Promise<T> {
  const response = await fetch(route, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  })
  return readResponse<T>(route, response)
}

async function readResponse<T>(route: string, response: Response): Promise<T> {
  const proxyError =
    import.meta.env.PROD &&
    ([502, 503, 504].includes(response.status) ||
      response.headers.get('content-type')?.includes('text/html'))
      ? 'The hosted API may be waking up. Try again in about a minute.'
      : 'The request could not be completed.'
  if (!response.ok) {
    if (response.status === 401 && !route.startsWith('/api/auth/'))
      window.dispatchEvent(new Event('commerceiq-unauthorized'))
    const body = await response.json().catch(() => null)
    throw new Error(
      typeof body?.detail === 'string' ? body.detail : (body?.detail?.[0]?.msg ?? proxyError),
    )
  }
  if (response.status === 204) return undefined as T
  return response.json().catch(() => {
    throw new Error(proxyError)
  })
}

export const catalogQuery = queryOptions({
  queryKey: ['dataset-catalog'],
  queryFn: ({ signal }) => request<DatasetInfo[]>('/api/datasets', signal),
  staleTime: 30_000,
})

export function datasetQuery(id: string) {
  return queryOptions({
    queryKey: ['dataset', id],
    queryFn: ({ signal }) =>
      request<Dataset>('/api/dataset?' + new URLSearchParams({ dataset: id }), signal),
    staleTime: 30_000,
  })
}

export function optionsQuery(id: string) {
  return queryOptions({
    queryKey: ['filter-options', id],
    queryFn: ({ signal }) =>
      request<FilterOptions>(
        '/api/dashboard/filters?' + new URLSearchParams({ dataset: id }),
        signal,
      ),
    staleTime: 300_000,
  })
}

export function filterQueryString(filters: Filters) {
  return new URLSearchParams(Object.entries(filters).filter(([, value]) => value))
}

export function dashboardQuery(filters: Filters) {
  const query = filterQueryString(filters)
  return queryOptions({
    queryKey: ['dashboard', filters],
    queryFn: ({ signal }) => request<Dashboard>('/api/dashboard?' + query.toString(), signal),
    staleTime: 30_000,
  })
}
