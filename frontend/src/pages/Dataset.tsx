import { ChevronDown, Database, ExternalLink, FileText, ShieldCheck, Table2 } from 'lucide-react'
import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { DashboardSkeleton, PageState } from '@/components/PageState'
import { ProvenanceBadge } from '@/features/datasets/Source'
import { UploadPanel } from '@/features/datasets/UploadPanel'
import { useSession } from '@/features/access/session'
import { useActiveDataset } from '@/features/datasets/active'
import { count, prettyDate } from '@/lib/format'

const qualityLabels: Record<string, string> = {
  repeat_orders: 'Orders placed by returning simulated buyers',
  inactive_buyers_90_days: 'Simulated buyers inactive for 90 days',
  simulated_order_refunds: 'Simulated order-line refunds',
  uploaded_source_rows: 'Mapped source rows',
  distinct_customers: 'Permanent customer IDs',
  delivered_order_missing_delivery_timestamp: 'Delivered orders without a delivery timestamp',
  delivery_timestamp_before_purchase: 'Deliveries dated before purchase',
  categories_without_translation: 'Source categories without English translations',
  customer_zip_prefixes_without_geolocation: 'Customer ZIP prefixes without geolocation',
  seller_zip_prefixes_without_geolocation: 'Seller ZIP prefixes without geolocation',
  reused_review_ids: 'Review rows beyond the count of distinct review IDs',
  additional_reviews_per_order: 'Additional review rows on orders with multiple reviews',
  out_of_range_geolocation_coordinates: 'Coordinates outside the valid latitude or longitude range',
}

export default function Dataset({ quality = false }: { quality?: boolean }) {
  const canUpload = useSession().data?.user?.role !== 'guest'
  const dataset = useActiveDataset()
  const location = useLocation()
  useEffect(() => {
    if (!quality && location.hash === '#custom-upload')
      document.getElementById('custom-upload')?.scrollIntoView()
  }, [location.hash, quality])
  const snapshot = dataset.data?.snapshot
  const files = Object.entries(snapshot?.profile.files ?? {}).sort(([, a], [, b]) =>
    a.filename.localeCompare(b.filename),
  )
  const total = files.reduce((sum, [, file]) => sum + file.rows, 0)
  return (
    <div className="page">
      <section className="page-heading">
        <div>
          <h1>{quality ? 'Data quality' : 'Dataset manager'}</h1>
          <p>
            {quality
              ? 'Validation results and source data exceptions for the active snapshot.'
              : 'Inspect the source files, schema, and coverage for the selected dataset.'}
          </p>
        </div>
        {(dataset.data?.kind === 'historical' ||
          dataset.data?.kind === 'market' ||
          dataset.data?.kind === 'international') && (
          <a
            className="button button-outline button-default source-link"
            href={
              dataset.data.kind === 'market'
                ? 'https://unctadstat.unctad.org/datacentre/dataviewer/US.ECommerceTotal'
                : dataset.data.kind === 'international'
                  ? 'https://www.analyticsengineering.com/datasets/ecommerce-sales'
                  : 'https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce'
            }
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink size={15} /> Dataset source
          </a>
        )}
      </section>
      {dataset.isError ? (
        <PageState title="Dataset unavailable" error={dataset.error} retry={dataset.refetch} />
      ) : dataset.isPending ? (
        <DashboardSkeleton />
      ) : !snapshot ? (
        <section className="page-state panel">
          <span className="state-icon">
            <Database size={24} />
          </span>
          <h2>
            {dataset.data?.kind === 'market' || dataset.data?.kind === 'international'
              ? 'Import the available source files'
              : dataset.data?.id === 'modern'
                ? 'Generate Modern E-Commerce'
                : 'Import your Olist snapshot'}
          </h2>
          <p>
            {dataset.data?.kind === 'market' || dataset.data?.kind === 'international'
              ? 'Apply database migrations and run the corresponding source importer.'
              : dataset.data?.id === 'modern'
                ? 'Run the simulator from the backend directory after applying migrations.'
                : 'Place the nine Olist CSVs in data/raw/olist and run the importer from the backend directory.'}
          </p>
          <pre>
            {dataset.data?.kind === 'market' || dataset.data?.kind === 'international'
              ? 'python -m app.datasets.global_load ' + dataset.data.id
              : dataset.data?.id === 'modern'
                ? 'python -m app.datasets.simulate'
                : 'python -m app.ingestion.load'}
          </pre>
        </section>
      ) : (
        <>
          <section className="panel dataset-summary">
            <span className="state-icon">
              {quality ? <ShieldCheck size={24} /> : <Database size={24} />}
            </span>
            <div>
              <h2>{dataset.data?.name}</h2>
              {dataset.data && <ProvenanceBadge dataset={dataset.data} />}
              <p>
                {dataset.data?.metadata.annual
                  ? snapshot.profile.coverage.start.slice(0, 4) +
                    '–' +
                    snapshot.profile.coverage.end.slice(0, 4) +
                    ' · Annual indicators'
                  : prettyDate(snapshot.profile.coverage.start) +
                    ' – ' +
                    prettyDate(snapshot.profile.coverage.end) +
                    ' · ' +
                    dataset.data?.currency}
              </p>
            </div>
            <div className="dataset-stat">
              <strong>{count(total)}</strong>
              <span>Stored rows</span>
            </div>
            <div className="dataset-stat">
              <strong>{files.length}</strong>
              <span>Validated files</span>
            </div>
            <div className="dataset-stat">
              <strong>{prettyDate(snapshot.imported_at)}</strong>
              <span>Imported on</span>
            </div>
          </section>
          {quality && (
            <section className="panel quality-notes">
              <header className="panel-header">
                <div>
                  <h2>Validation findings</h2>
                  <p>Missing optional fields and known source exceptions are preserved.</p>
                </div>
              </header>
              <dl>
                {Object.entries(snapshot.profile.quality_notes)
                  .sort()
                  .map(([key, value]) => (
                    <div key={key}>
                      <dt>{qualityLabels[key] ?? key}</dt>
                      <dd>{count(value)}</dd>
                    </div>
                  ))}
              </dl>
            </section>
          )}
          <section className="panel inventory-panel">
            <header className="panel-header">
              <div>
                <h2>{quality ? 'Columns and relationships' : 'Source files'}</h2>
                <p>Expand a file to inspect column types, missing values, keys, and checksums.</p>
              </div>
              {!quality && (
                <Link to={{ pathname: '/quality', search: location.search }} className="text-link">
                  Data quality
                </Link>
              )}
            </header>
            {files.map(([key, file]) => (
              <details key={key} className="file-detail">
                <summary>
                  <FileText size={17} />
                  <strong>{file.filename}</strong>
                  <span>{count(file.rows)} rows</span>
                  <ChevronDown size={15} />
                </summary>
                <div className="file-body">
                  <div className="file-meta">
                    <span>
                      Exact duplicate rows <strong>{count(file.duplicate_rows)}</strong>
                    </span>
                    <span>
                      Source key <code>{file.key.length ? file.key.join(', ') : 'None'}</code>
                    </span>
                    <span>
                      SHA-256 <code>{file.sha256}</code>
                    </span>
                  </div>
                  <div className="table-overflow">
                    <table>
                      <thead>
                        <tr>
                          <th scope="col">
                            <Table2 size={15} /> Source column
                          </th>
                          <th scope="col">Type</th>
                          <th scope="col">Nullable</th>
                          <th scope="col">Missing</th>
                        </tr>
                      </thead>
                      <tbody>
                        {file.columns.map((column) => (
                          <tr key={column.name}>
                            <td>
                              <code>{column.source}</code>
                            </td>
                            <td>{column.type}</td>
                            <td>{column.nullable ? 'Yes' : 'No'}</td>
                            <td>{count(column.missing)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {!!file.relationships.length && (
                    <ul className="file-relations">
                      {file.relationships.map(({ column, table, target, orphans }) => (
                        <li key={column}>
                          <code>{column}</code> references{' '}
                          <code>
                            {table}.{target}
                          </code>{' '}
                          · {orphans} unmatched rows
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </details>
            ))}
          </section>
        </>
      )}
      {!quality && canUpload && <UploadPanel />}
    </div>
  )
}
