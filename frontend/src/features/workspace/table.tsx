import { ArrowDown, ArrowUp, ArrowUpDown, Columns3, Download, Search } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import type { DatasetInfo, Period } from '@/lib/api'
import { count, fixed, money, prettyDate, words } from '@/lib/format'

export type Cell = string | number | null
export type Row = Record<string, Cell>
export type Column = { key: string; label: string; format?: (value: Cell) => ReactNode }
export const cash = (currency: string) => (value: Cell) =>
  typeof value === 'number' ? money(value, currency) : '—'
export const numeric = (value: Cell) => (typeof value === 'number' ? count(value) : '—')
export const detail = (value: Cell) => (typeof value === 'number' ? fixed(value) : '—')
export const percent = (value: Cell) => (typeof value === 'number' ? fixed(value) + '%' : '—')
export const human = (value: Cell) => (value == null ? '—' : words(String(value)))
export const day = (value: Cell) => (value == null ? '—' : prettyDate(String(value)))
export const shortId = (value: Cell) => (
  <code title={String(value)}>{String(value).slice(0, 12)}…</code>
)
const tableCollator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

function csv(value: Cell) {
  const clean =
    typeof value === 'string' && /^[\s]*[=+@-]/.test(value) ? "'" + value : String(value ?? '')
  return '"' + clean.replaceAll('"', '""') + '"'
}

export function exportTable(
  title: string,
  rows: Row[],
  columns: Column[],
  dataset: DatasetInfo,
  period: Period,
) {
  const metadata = [dataset.id, dataset.provenance, dataset.currency, period.start, period.end]
  const lines = [
    [
      'Dataset',
      'Provenance',
      'Currency',
      'Date start',
      'Date end',
      ...columns.map(({ label }) => label),
    ],
    ...rows.map((row) => [...metadata, ...columns.map(({ key }) => row[key])]),
  ].map((row) => row.map(csv).join(','))
  const href = URL.createObjectURL(
    new Blob(['\ufeff', lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }),
  )
  const link = document.createElement('a')
  link.href = href
  link.download =
    'commerceiq-' +
    dataset.provenance +
    '-' +
    title.toLowerCase().replace(/[^a-z0-9]+/g, '-') +
    '.csv'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(href), 1000)
}

export function WorkspaceTable({
  title,
  note,
  rows,
  columns,
  dataset,
  period,
  onRow,
  actionLabel,
  footer,
}: {
  title: string
  note?: string
  rows: Row[]
  columns: Column[]
  dataset?: DatasetInfo
  period?: Period
  onRow?: (row: Row) => void
  actionLabel?: (row: Row) => string
  footer?: ReactNode
}) {
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<{ key: string; ascending: boolean }>()
  const [hiddenColumns, setHiddenColumns] = useState<string[]>([])
  const [page, setPage] = useState(1)
  const visibleColumns = columns.filter(({ key }) => !hiddenColumns.includes(key))
  const term = search.toLowerCase().trim()
  const matching = term
    ? rows.filter((row) =>
        columns.some(({ key }) =>
          String(row[key] ?? '')
            .toLowerCase()
            .includes(term),
        ),
      )
    : rows
  const ordered = sort
    ? [...matching].sort((left, right) => {
        const a = left[sort.key]
        const b = right[sort.key]
        if (a == null || b == null) return Number(a == null) - Number(b == null)
        const order =
          typeof a === 'number' && typeof b === 'number'
            ? a - b
            : tableCollator.compare(String(a), String(b))
        return sort.ascending ? order : -order
      })
    : matching
  const pageSize = 16
  const pageCount = Math.ceil(ordered.length / pageSize)
  const active = Math.min(page, Math.max(1, pageCount))
  const shown = footer ? ordered : ordered.slice((active - 1) * pageSize, active * pageSize)
  return (
    <section className="panel workspace-table">
      <header className="panel-header">
        <div>
          <h2>{title}</h2>
          {note && <p>{note}</p>}
        </div>
        {rows.length > 0 && (
          <div className="grid-actions">
            {columns.length >= 5 && (
              <details className="grid-columns">
                <summary className="button button-outline button-small">
                  <Columns3 size={14} aria-hidden="true" /> Columns
                </summary>
                <fieldset>
                  <legend className="sr-only">{title} visible columns</legend>
                  {columns.map(({ key, label }) => {
                    const visible = !hiddenColumns.includes(key)
                    return (
                      <label key={key}>
                        <input
                          type="checkbox"
                          checked={visible}
                          disabled={visible && visibleColumns.length === 1}
                          onChange={() => {
                            if (visible && sort?.key === key) setSort(undefined)
                            setHiddenColumns((previous) =>
                              visible
                                ? [...previous, key]
                                : previous.filter((name) => name !== key),
                            )
                          }}
                        />
                        {label}
                      </label>
                    )
                  })}
                </fieldset>
              </details>
            )}
            {dataset && period && (
              <Button
                size="small"
                aria-label={'Export ' + title}
                onClick={() => exportTable(title, rows, columns, dataset, period)}
              >
                <Download size={15} /> CSV
              </Button>
            )}
          </div>
        )}
      </header>
      {rows.length > pageSize && !footer && (
        <label className="grid-search">
          <Search size={15} aria-hidden="true" />
          <input
            value={search}
            aria-label={'Search ' + title}
            placeholder="Search records"
            onChange={(event) => {
              setSearch(event.target.value)
              setPage(1)
            }}
          />
        </label>
      )}
      {shown.length ? (
        <div className="table-overflow" tabIndex={0} aria-label={title}>
          <table>
            <thead>
              <tr>
                {visibleColumns.map((column) => {
                  const selected = column.key === sort?.key
                  const SortIcon = selected ? (sort.ascending ? ArrowUp : ArrowDown) : ArrowUpDown
                  return (
                    <th
                      scope="col"
                      key={column.key}
                      aria-sort={
                        selected ? (sort.ascending ? 'ascending' : 'descending') : undefined
                      }
                    >
                      <button
                        type="button"
                        className="grid-sort"
                        title={'Sort by ' + column.label}
                        onClick={() => {
                          setSort({ key: column.key, ascending: !selected || !sort.ascending })
                          setPage(1)
                        }}
                      >
                        {column.label}
                        <SortIcon size={12} aria-hidden="true" />
                      </button>
                    </th>
                  )
                })}
                {onRow && <th scope="col">Explore</th>}
              </tr>
            </thead>
            <tbody>
              {shown.map((row, index) => (
                <tr key={index}>
                  {visibleColumns.map(({ key, format }) => (
                    <td key={key} data-numeric={typeof row[key] === 'number'}>
                      {format ? format(row[key]) : (row[key] ?? '—')}
                    </td>
                  ))}
                  {onRow && (
                    <td>
                      <button
                        type="button"
                        className="text-link"
                        aria-label={actionLabel?.(row)}
                        onClick={() => onRow(row)}
                      >
                        Filter
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="workspace-note subtle">No matching records were available for this view.</p>
      )}
      {footer}
      {!footer && pageCount > 1 && (
        <div className="table-pager">
          <span className="subtle">
            {count((active - 1) * pageSize + 1)}–
            {count(Math.min(active * pageSize, ordered.length))} of {count(ordered.length)} records
          </span>
          <div>
            <Button
              size="small"
              aria-label={'Previous page of ' + title}
              disabled={active === 1}
              onClick={() => setPage(active - 1)}
            >
              Previous
            </Button>
            <Button
              size="small"
              aria-label={'Next page of ' + title}
              disabled={active === pageCount}
              onClick={() => setPage(active + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}
