import { BookOpen, Moon, Sun } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { WorkspaceAccounts } from '@/features/access/SessionGate'
import { useTheme } from '@/lib/theme'

export default function System({ documentation = false }: { documentation?: boolean }) {
  const { theme, setTheme } = useTheme()
  return (
    <div className="page">
      <section className="page-heading">
        <div>
          <h1>{documentation ? 'Documentation' : 'Settings'}</h1>
          <p>
            {documentation
              ? 'How CommerceIQ imports and measures commerce data.'
              : 'Manage your display preferences and workspace access.'}
          </p>
        </div>
      </section>
      {documentation ? (
        <section className="panel doc-panel">
          <span className="state-icon">
            <BookOpen size={22} />
          </span>
          <h2>Reading the dashboard</h2>
          <p>
            <strong>Sales.</strong> Product sales sum delivered line prices in the active dataset’s
            currency. The total excludes freight and payment adjustments.
          </p>
          <p>
            <strong>Filters.</strong> Dates use purchase timestamps from the active source.
            Category, seller, and product select line items, while payment method selects any order
            with that payment method. Customer state comes from the order’s customer record.
          </p>
          <p>
            <strong>Comparisons.</strong> The previous period has the same number of days and ends
            immediately before the selected period. Comparisons require complete source coverage for
            both periods. The chart aligns buckets by elapsed calendar days and shows both actual
            date ranges in its data table.
          </p>
          <p>
            <strong>Acquisition.</strong> A buyer is first-time if their earliest observed delivered
            order in the active source falls in the selected period or chart bucket.
          </p>
          <p>
            <strong>Delivery.</strong> A delivery is on time when it arrives by the promised
            calendar date. Orders without valid delivery timestamps are excluded from the rate.
          </p>
          <p>
            <strong>Retention.</strong> Select a shorter date range to measure the share of
            customers who bought in both periods. Open the analytics workspace to explore monthly
            acquisition cohorts.
          </p>
          <div className="doc-links">
            <Link className="text-link" to="/quality">
              Inspect data quality
            </Link>
            <a className="text-link" href="/api/docs" target="_blank" rel="noreferrer">
              Explore the API
            </a>
          </div>
        </section>
      ) : (
        <>
          <section className="panel doc-panel">
            <h2>Appearance</h2>
            <p>Theme preference is saved on this device.</p>
            <div className="theme-options">
              <Button
                aria-pressed={theme === 'dark'}
                variant={theme === 'dark' ? 'default' : 'outline'}
                onClick={() => setTheme('dark')}
              >
                <Moon size={16} /> Obsidian dark
              </Button>
              <Button
                aria-pressed={theme === 'light'}
                variant={theme === 'light' ? 'default' : 'outline'}
                onClick={() => setTheme('light')}
              >
                <Sun size={16} /> Light
              </Button>
            </div>
          </section>
          <WorkspaceAccounts />
        </>
      )}
    </div>
  )
}
