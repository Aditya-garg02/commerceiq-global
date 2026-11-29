import { useQuery } from '@tanstack/react-query'
import { Check, Database, FileUp, FlaskConical, Globe2, Info, RotateCw } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/dialog'
import { catalogQuery, type DatasetInfo } from '@/lib/api'
import { count, prettyDate } from '@/lib/format'
import { provenanceLabel } from './active'

export function ProvenanceBadge({ dataset }: { dataset: DatasetInfo }) {
  return (
    <span className={'provenance-badge provenance-' + dataset.provenance}>
      {dataset.provenance === 'synthetic' && <FlaskConical size={13} />}
      {provenanceLabel(dataset)}
    </span>
  )
}

export function SourcePanel({ dataset }: { dataset: DatasetInfo }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button
        size="small"
        className="data-source-button"
        aria-label="Data source"
        onClick={() => setOpen(true)}
      >
        <Info size={15} /> <span>Data source</span>
      </Button>
      <Modal open={open} onOpenChange={setOpen} title={dataset.name} description={dataset.source}>
        <ProvenanceBadge dataset={dataset} />
        {dataset.provenance === 'synthetic' && (
          <p className="simulation-note">These transactions are simulated.</p>
        )}
        {dataset.provenance === 'official' && (
          <p className="simulation-note">Annual economy-level statistics from UNCTADstat.</p>
        )}
        <dl className="source-details">
          <div>
            <dt>{dataset.metadata.annual ? 'Reporting years' : 'Order coverage'}</dt>
            <dd>
              {dataset.coverage
                ? dataset.metadata.annual
                  ? dataset.coverage.start.slice(0, 4) + '–' + dataset.coverage.end.slice(0, 4)
                  : prettyDate(dataset.coverage.start) + ' – ' + prettyDate(dataset.coverage.end)
                : 'Awaiting import'}
            </dd>
          </div>
          <div>
            <dt>{dataset.metadata.annual ? 'Latest reporting year' : 'Latest order date'}</dt>
            <dd>
              {dataset.coverage
                ? dataset.metadata.annual
                  ? dataset.coverage.end.slice(0, 4)
                  : prettyDate(dataset.coverage.end)
                : '—'}
            </dd>
          </div>
          <div>
            <dt>Loaded on</dt>
            <dd>{dataset.imported_at ? prettyDate(dataset.imported_at) : '—'}</dd>
          </div>
          <div>
            <dt>{dataset.metadata.annual ? 'Source records' : 'Order records'}</dt>
            <dd>{dataset.record_count == null ? '—' : count(dataset.record_count)}</dd>
          </div>
          <div>
            <dt>Reported units</dt>
            <dd>{dataset.metadata.annual ? 'USD millions and percentages' : dataset.currency}</dd>
          </div>
          {dataset.metadata.countries?.length ? (
            <div>
              <dt>Countries</dt>
              <dd>{dataset.metadata.countries.join(', ')}</dd>
            </div>
          ) : null}
          {dataset.metadata.seed != null && (
            <div>
              <dt>Generator seed</dt>
              <dd>
                <code>{dataset.metadata.seed}</code>
              </dd>
            </div>
          )}
          {dataset.metadata.worksheet && (
            <div>
              <dt>Worksheet</dt>
              <dd>{dataset.metadata.worksheet}</dd>
            </div>
          )}
        </dl>
      </Modal>
    </>
  )
}

export function DatasetPicker({
  open,
  active,
  onOpenChange,
  onSelect,
  onUpload,
}: {
  open: boolean
  active: string
  onOpenChange: (open: boolean) => void
  onSelect: (dataset: string) => void
  onUpload?: () => void
}) {
  const catalog = useQuery({ ...catalogQuery, enabled: open })
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Switch dataset"
      description="Choose the source for your dashboard and analysis."
      className="source-picker-dialog"
    >
      {catalog.isPending && (
        <p role="status" className="subtle">
          Loading datasets…
        </p>
      )}
      {catalog.isError && (
        <p role="alert" className="subtle">
          {catalog.error.message}
        </p>
      )}
      <div className="dataset-picker-list">
        {catalog.data?.map((entry) => {
          const Icon =
            entry.provenance === 'official'
              ? Globe2
              : entry.provenance === 'synthetic'
                ? FlaskConical
                : Database
          const range = entry.coverage
            ? entry.coverage.start.slice(0, 4) + '–' + entry.coverage.end.slice(0, 4)
            : ''
          return (
            <button
              className="dataset-option"
              aria-label={'Switch to ' + entry.name + ' · ' + provenanceLabel(entry)}
              aria-current={entry.id === active}
              key={entry.id}
              onClick={() => onSelect(entry.id)}
            >
              <span className="dataset-icon">
                <Icon size={18} />
              </span>
              <span>
                <strong>{entry.name}</strong>
                <small>
                  {range}
                  {range && ' · '}
                  {entry.metadata.annual ? 'Annual indicators' : entry.currency}
                  {entry.record_count == null
                    ? ' · Awaiting import'
                    : ' · ' +
                      count(entry.record_count) +
                      (entry.metadata.annual ? ' records' : ' orders')}
                </small>
                <small className="dataset-option-source">
                  {entry.imported_at ? 'Imported ' + prettyDate(entry.imported_at) : entry.source}
                  {entry.metadata.countries?.length
                    ? ' · ' + entry.metadata.countries.length + ' countries'
                    : ''}
                </small>
              </span>
              <ProvenanceBadge dataset={entry} />
              {entry.id === active && <Check className="active-selection" size={16} />}
            </button>
          )
        })}
        {onUpload && (
          <button className="dataset-option" onClick={onUpload}>
            <span className="dataset-icon">
              <FileUp size={18} />
            </span>
            <span>
              <strong>Custom Uploaded Dataset</strong>
              <small>Preview and map a CSV or Excel file</small>
            </span>
          </button>
        )}
      </div>
    </Modal>
  )
}

const mainSourceOrder = ['olist', 'analytics-engineering', 'unctad']

export function DatasetDropdown({
  active,
  current,
  onSelect,
  onBrowse,
  onUpload,
}: {
  active: string
  current?: DatasetInfo
  onSelect: (id: string) => void
  onBrowse: () => void
  onUpload?: () => void
}) {
  const catalog = useQuery(catalogQuery)
  const entries = catalog.data ?? (current ? [current] : [])
  const primary = mainSourceOrder.flatMap((id) => entries.filter((entry) => entry.id === id))
  const rest = entries.filter((entry) => !mainSourceOrder.includes(entry.id))
  return (
    <div className="topbar-dataset">
      <label className="topbar-dataset-field">
        <span className="topbar-dataset-label">Dataset</span>
        <select
          value={active}
          onChange={(event) => {
            const choice = event.target.value
            if (choice === ':browse') onBrowse()
            else if (choice === ':upload') onUpload?.()
            else onSelect(choice)
          }}
        >
          {!entries.some(({ id }) => id === active) && (
            <option value={active} disabled>
              {catalog.isPending
                ? 'Loading datasets…'
                : catalog.isError
                  ? 'Dataset list unavailable'
                  : 'Select a dataset'}
            </option>
          )}
          {[...primary, ...rest].map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.name}
              {entry.ready ? '' : ' · Awaiting import'}
            </option>
          ))}
          <optgroup label="Dataset actions">
            <option value=":browse">Browse dataset details…</option>
            {onUpload && <option value=":upload">Upload CSV or Excel…</option>}
          </optgroup>
        </select>
      </label>
      {catalog.isError && (
        <Button
          size="icon"
          variant="ghost"
          aria-label="Retry dataset list"
          title="Retry dataset list"
          onClick={() => catalog.refetch()}
        >
          <RotateCw size={15} />
        </Button>
      )}
    </div>
  )
}
