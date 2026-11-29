import { lazy, Suspense } from 'react'
import { createBrowserRouter, isRouteErrorResponse, Link, useRouteError } from 'react-router-dom'
import { AppShell } from '@/layout/AppShell'
import { DashboardSkeleton } from '@/components/PageState'
import { SessionGate } from '@/features/access/SessionGate'

const Dashboard = lazy(() => import('@/pages/Dashboard'))
const Insights = lazy(() => import('@/pages/Insights'))
const Analytics = lazy(() => import('@/pages/Analytics'))
const Dataset = lazy(() => import('@/pages/Dataset'))
const System = lazy(() => import('@/pages/System'))
const Sales = lazy(() => import('@/pages/Sales'))
const Customers = lazy(() => import('@/pages/Customers'))
const Markets = lazy(() => import('@/pages/Markets'))
const International = lazy(() => import('@/pages/International'))
const Forecast = lazy(() => import('@/pages/Forecast'))
const Reports = lazy(() => import('@/pages/Reports'))
const Assistant = lazy(() => import('@/pages/Assistant'))
const Scenario = lazy(() => import('@/pages/Scenario'))
const Lineage = lazy(() => import('@/pages/Lineage'))

function RouteError() {
  const error = useRouteError()
  return (
    <section className="page-state panel">
      <h1>
        {isRouteErrorResponse(error) && error.status === 404
          ? 'Page not found'
          : 'This page could not load'}
      </h1>
      <p>Return to the dashboard to continue.</p>
      <Link className="text-link" to="/">
        Open dashboard
      </Link>
    </section>
  )
}

export const router = createBrowserRouter([
  {
    element: (
      <SessionGate>
        <AppShell />
      </SessionGate>
    ),
    errorElement: <RouteError />,
    children: [
      {
        index: true,
        element: (
          <Suspense fallback={<DashboardSkeleton />}>
            <Dashboard />
          </Suspense>
        ),
      },
      {
        path: 'insights',
        element: (
          <Suspense fallback={<DashboardSkeleton />}>
            <Insights />
          </Suspense>
        ),
      },
      {
        path: 'datasets',
        element: (
          <Suspense fallback={<DashboardSkeleton />}>
            <Dataset />
          </Suspense>
        ),
      },
      {
        path: 'analytics',
        element: (
          <Suspense fallback={<DashboardSkeleton />}>
            <Analytics />
          </Suspense>
        ),
      },
      {
        path: 'sales/:view',
        element: (
          <Suspense fallback={<DashboardSkeleton />}>
            <Sales />
          </Suspense>
        ),
      },
      {
        path: 'markets',
        element: (
          <Suspense fallback={<DashboardSkeleton />}>
            <Markets />
          </Suspense>
        ),
      },
      {
        path: 'international',
        element: (
          <Suspense fallback={<DashboardSkeleton />}>
            <International />
          </Suspense>
        ),
      },
      {
        path: 'customers/:view',
        element: (
          <Suspense fallback={<DashboardSkeleton />}>
            <Customers />
          </Suspense>
        ),
      },
      {
        path: 'forecast',
        element: (
          <Suspense fallback={<DashboardSkeleton />}>
            <Forecast />
          </Suspense>
        ),
      },
      {
        path: 'reports',
        element: (
          <Suspense fallback={<DashboardSkeleton />}>
            <Reports />
          </Suspense>
        ),
      },
      {
        path: 'assistant',
        element: (
          <Suspense fallback={<DashboardSkeleton />}>
            <Assistant />
          </Suspense>
        ),
      },
      {
        path: 'scenarios',
        element: (
          <Suspense fallback={<DashboardSkeleton />}>
            <Scenario />
          </Suspense>
        ),
      },
      {
        path: 'lineage',
        element: (
          <Suspense fallback={<DashboardSkeleton />}>
            <Lineage />
          </Suspense>
        ),
      },
      {
        path: 'quality',
        element: (
          <Suspense fallback={<DashboardSkeleton />}>
            <Dataset quality />
          </Suspense>
        ),
      },
      {
        path: 'settings',
        element: (
          <Suspense fallback={<DashboardSkeleton />}>
            <System />
          </Suspense>
        ),
      },
      {
        path: 'documentation',
        element: (
          <Suspense fallback={<DashboardSkeleton />}>
            <System documentation />
          </Suspense>
        ),
      },
      {
        path: '*',
        element: (
          <section className="page-state panel">
            <h1>Page not found</h1>
            <Link className="text-link" to="/">
              Open dashboard
            </Link>
          </section>
        ),
      },
    ],
  },
])
