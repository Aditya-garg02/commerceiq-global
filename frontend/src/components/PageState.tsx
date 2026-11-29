import { Database, TriangleAlert } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { Button } from '@/components/ui/button'

export function PageState({
  title,
  description,
  error,
  retry,
}: {
  title: string
  description?: string
  error?: Error | null
  retry?: () => void
}) {
  const Icon = error ? TriangleAlert : Database
  const location = useLocation()
  return (
    <div className="page-state panel" role={error ? 'alert' : undefined}>
      <span className="state-icon">
        <Icon size={24} />
      </span>
      <h2>{title}</h2>
      <p>
        {error
          ? error.message
          : (description ?? 'Import or generate this dataset to populate the workspace.')}
      </p>
      {retry ? (
        <Button onClick={retry}>Try again</Button>
      ) : (
        <Link className="text-link" to={{ pathname: '/datasets', search: location.search }}>
          Open Dataset Manager
        </Link>
      )}
    </div>
  )
}

export function DashboardSkeleton() {
  return (
    <div className="loading-grid" role="status" aria-label="Loading dashboard">
      <div className="kpi-grid">
        {[1, 2, 3, 4].map((key) => (
          <div className="skeleton skeleton-kpi" key={key} />
        ))}
      </div>
      <div className="dashboard-split">
        <div className="skeleton skeleton-chart" />
        <div className="skeleton skeleton-chart" />
      </div>
    </div>
  )
}
