import { useQuery } from '@tanstack/react-query'
import { ArrowDownRight, ArrowUpLeft, Braces, Database, FileText, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { DashboardSkeleton, PageState } from '@/components/PageState'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/dialog'
import { ProvenanceBadge } from '@/features/datasets/Source'
import { selectionSearch, useActiveDataset } from '@/features/datasets/active'
import LineageChart, { downloadFile } from '@/features/lineage/LineageChart'
import {
  kindLabels,
  reachable,
  trace,
  type Direction,
  type Lineage as LineageData,
  type LineageNode,
  type NodeKind,
} from '@/features/lineage/graph'
import { request } from '@/lib/api'
import { count, prettyDate, words } from '@/lib/format'

const categories: NodeKind[] = [
  'metric',
  'file',
  'table',
  'source',
  'column',
  'validation',
  'transform',
  'calculation',
  'service',
  'api',
  'chart',
  'report',
  'dataset',
]
const directions = [
  { value: 'both', label: 'Full path' },
  { value: 'upstream', label: 'Upstream', icon: ArrowUpLeft },
  { value: 'downstream', label: 'Impact', icon: ArrowDownRight },
] as const
const graphUrl = '/api/lineage'
const stamp = (date: string | null) => (date ? prettyDate(date) : 'Awaiting import')

export default function Lineage() {
  const dataset = useActiveDataset()
  return (
    <div className="page intelligence-page lineage-page">
      <header className="page-heading">
        <div>
          {dataset.data && (
            <div className="page-context">
              <ProvenanceBadge dataset={dataset.data} />
              <strong>{dataset.data.name}</strong>
            </div>
          )}
          <h1>Interactive Data Lineage</h1>
          <p>Trace analytical results to their source files, columns, and calculations.</p>
        </div>
      </header>
      {dataset.isPending ? (
        <DashboardSkeleton />
      ) : dataset.isError ? (
        <PageState title="Dataset unavailable" error={dataset.error} retry={dataset.refetch} />
      ) : !dataset.data.ready ? (
        <PageState
          title="Import a dataset to inspect its lineage"
          description="Lineage uses the recorded mappings and import manifest."
        />
      ) : (
        <LineageWorkspace key={dataset.data.id} dataset={dataset.data.id} />
      )}
    </div>
  )
}

function LineageWorkspace({ dataset }: { dataset: string }) {
  const library = useQuery({
    queryKey: ['lineage', dataset],
    queryFn: ({ signal }) =>
      request<LineageData>(graphUrl + '?' + new URLSearchParams({ dataset }), signal),
    staleTime: 60_000,
  })
  if (library.isPending) return <DashboardSkeleton />
  if (library.isError)
    return <PageState title="Lineage unavailable" error={library.error} retry={library.refetch} />
  return <Explorer data={library.data} />
}

function Explorer({ data }: { data: LineageData }) {
  const [selected, setSelected] = useState(data.metrics[0] ?? 'dataset')
  const [direction, setDirection] = useState<Direction>('both')
  const [columns, showColumns] = useState(false)
  const [steps, showSteps] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [search, setSearch] = useState('')
  const nodeIndex = useMemo(() => new Map(data.nodes.map((node) => [node.id, node])), [data.nodes])
  const focus = nodeIndex.get(selected) ?? data.nodes[0]
  const graph = useMemo(
    () => trace(data, selected, direction, columns, steps),
    [data, selected, direction, columns, steps],
  )
  const upstream = useMemo(() => reachable(data, selected, 'upstream'), [data, selected])
  const downstream = useMemo(() => reachable(data, selected, 'downstream'), [data, selected])
  const filename = 'commerceiq-lineage-' + data.source.provenance + '-' + data.source.id
  const visible = data.nodes.filter((node) =>
    [node.label, node.field, kindLabels[node.kind]]
      .join(' ')
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  )
  function pick(id: string) {
    const kind = nodeIndex.get(id)?.kind
    setSelected(id)
    if (kind === 'source' || kind === 'column') showColumns(true)
    if (kind === 'validation' || kind === 'transform') showSteps(true)
  }
  function exportJson() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
    )
    downloadFile(url, filename + '.json')
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <>
      <section className="panel lineage-context" aria-label="Snapshot provenance">
        <div className="lineage-context-item">
          <span>Source coverage</span>
          <strong>
            {data.source.coverage
              ? data.source.kind === 'market'
                ? data.source.coverage.start.slice(0, 4) +
                  '–' +
                  data.source.coverage.end.slice(0, 4)
                : prettyDate(data.source.coverage.start) +
                  ' – ' +
                  prettyDate(data.source.coverage.end)
              : 'Unavailable'}
          </strong>
        </div>
        <div className="lineage-context-item">
          <span>Imported</span>
          <strong>{stamp(data.source.imported_at)}</strong>
        </div>
        <div className="lineage-context-item">
          <span>Registered metrics</span>
          <strong>{count(data.metrics.length)}</strong>
        </div>
        <div className="lineage-context-item">
          <span>Dependencies</span>
          <strong>{count(data.edges.length)}</strong>
        </div>
        <Link
          to={{ pathname: '/quality', search: selectionSearch(data.source.id) }}
          className="button button-small button-outline"
        >
          Data quality
        </Link>
      </section>
      <div className="lineage-workbench">
        <aside className="panel lineage-explorer" id="lineage-explorer">
          <header className="panel-header">
            <div>
              <h2>Node explorer</h2>
              <p>{data.source.name}</p>
            </div>
            <Database size={16} />
          </header>
          <label className="lineage-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              value={search}
              placeholder="Search nodes"
              aria-label="Search lineage nodes"
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <div className="lineage-groups">
            {categories.map((kind) => {
              const group = visible.filter((node) => node.kind === kind)
              if (!group.length) return null
              return (
                <details key={kind} open={!!search || kind === 'metric' || kind === 'file'}>
                  <summary>
                    {kindLabels[kind]} <small>{group.length}</small>
                  </summary>
                  <ul>
                    {group.map((node) => (
                      <li key={node.id}>
                        <button
                          type="button"
                          aria-pressed={focus.id === node.id}
                          title={node.field ?? node.label}
                          onClick={() => pick(node.id)}
                        >
                          <span>{node.label}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </details>
              )
            })}
            {!visible.length && <p className="lineage-muted">No nodes match that search.</p>}
          </div>
        </aside>
        <section className="panel lineage-board">
          <header className="panel-header lineage-board-title">
            <div>
              <h2>Dependency graph</h2>
              <p>
                {focus.label} · {graph.nodes.length} visible nodes
              </p>
            </div>
            <Button size="small" onClick={exportJson}>
              <Braces size={14} />
              Export JSON
            </Button>
          </header>
          <div className="lineage-controls">
            <div className="lineage-direction" role="group" aria-label="Trace direction">
              {directions.map(({ value, label, ...options }) => (
                <button
                  type="button"
                  key={value}
                  aria-pressed={direction === value}
                  onClick={() => setDirection(value)}
                >
                  {'icon' in options && <options.icon size={13} aria-hidden="true" />}
                  {label}
                </button>
              ))}
            </div>
            <div className="lineage-toggles">
              <label>
                <input
                  type="checkbox"
                  checked={columns}
                  onChange={(event) => showColumns(event.target.checked)}
                />
                Columns
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={steps}
                  onChange={(event) => showSteps(event.target.checked)}
                />
                Import steps
              </label>
            </div>
            <a href="#lineage-explorer" className="text-link lineage-find">
              Find nodes
            </a>
          </div>
          <LineageChart
            graph={graph}
            selected={focus.id}
            filename={filename}
            onSelect={pick}
            onFullscreen={() => setExpanded(true)}
          />
          <p className="lineage-footnote">
            Documented dependencies for this snapshot. Select a node to inspect its evidence.
          </p>
        </section>
        <Inspector
          key={focus.id}
          node={focus}
          data={data}
          sources={data.nodes.filter(
            (item) => item.id !== focus.id && upstream.has(item.id) && item.kind === 'file',
          )}
          impacts={data.nodes.filter(
            (item) =>
              item.id !== focus.id &&
              downstream.has(item.id) &&
              ['metric', 'chart', 'report'].includes(item.kind),
          )}
          inspectSql={nodeIndex.get('calculation:' + focus.id.split(':')[1])?.sql}
          onSelect={pick}
        />
      </div>
      <Modal
        open={expanded}
        onOpenChange={setExpanded}
        className="intelligence-page lineage-fullscreen"
        title="Lineage graph"
        description={data.source.name + ' · ' + focus.label}
      >
        <LineageChart graph={graph} selected={focus.id} filename={filename} onSelect={pick} />
      </Modal>
    </>
  )
}

function Inspector({
  node,
  data,
  sources,
  impacts,
  inspectSql,
  onSelect,
}: {
  node: LineageNode
  data: LineageData
  sources: LineageNode[]
  impacts: LineageNode[]
  inspectSql?: string
  onSelect: (id: string) => void
}) {
  const sql = node.sql ?? inspectSql
  return (
    <aside className="panel lineage-inspector" aria-label="Node details">
      <header className="panel-header">
        <div>
          <h2>Node details</h2>
          <p>{kindLabels[node.kind]}</p>
        </div>
      </header>
      <div className="lineage-inspector-body">
        <h3>{node.label}</h3>
        {node.description !== node.formula && <p>{node.description}</p>}
        <dl>
          {node.formula && (
            <div>
              <dt>Calculation</dt>
              <dd>{node.formula}</dd>
            </div>
          )}
          {node.endpoint && (
            <div>
              <dt>Endpoint</dt>
              <dd>
                <code>{node.endpoint}</code>
              </dd>
            </div>
          )}
          {node.evidence && (
            <div>
              <dt>Code reference</dt>
              <dd>{node.evidence}</dd>
            </div>
          )}
          {node.related && (
            <div>
              <dt>Visualization</dt>
              <dd>{node.related}</dd>
            </div>
          )}
          {node.field && (
            <div>
              <dt>PostgreSQL field</dt>
              <dd>
                <code>{node.field}</code>
              </dd>
            </div>
          )}
          {node.data_type && (
            <div>
              <dt>Data type</dt>
              <dd>{node.data_type}</dd>
            </div>
          )}
          {node.nullable !== undefined && (
            <div>
              <dt>Nullable</dt>
              <dd>{node.nullable ? 'Yes' : 'No'}</dd>
            </div>
          )}
          {node.rows !== undefined && node.rows !== null && (
            <div>
              <dt>Rows in manifest</dt>
              <dd>{count(node.rows)}</dd>
            </div>
          )}
          {node.missing !== undefined && (
            <div>
              <dt>Recorded blanks</dt>
              <dd>{count(node.missing)}</dd>
            </div>
          )}
          {node.worksheet && (
            <div>
              <dt>Worksheet</dt>
              <dd>{node.worksheet}</dd>
            </div>
          )}
          {node.keys?.length ? (
            <div>
              <dt>Key</dt>
              <dd>{node.keys.join(', ')}</dd>
            </div>
          ) : null}
          {node.checksum && (
            <div>
              <dt>SHA-256</dt>
              <dd>
                <code>{node.checksum}</code>
              </dd>
            </div>
          )}
          {node.filters?.length ? (
            <div>
              <dt>Available scope filters</dt>
              <dd>{node.filters.join(', ')}</dd>
            </div>
          ) : null}
          {node.limitation && (
            <div>
              <dt>Limitations</dt>
              <dd>{node.limitation}</dd>
            </div>
          )}
        </dl>
        {node.route && (
          <Link
            className="text-link"
            to={{ pathname: node.route, search: selectionSearch(data.source.id) }}
          >
            Open related workspace
          </Link>
        )}
        {node.preview && <Sample key={node.id} dataset={data.source.id} file={node.preview} />}
        {sources.length > 0 && (
          <details>
            <summary>Upstream files ({sources.length})</summary>
            <ul>
              {sources.map((item) => (
                <li key={item.id}>
                  <button type="button" onClick={() => onSelect(item.id)}>
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
        {impacts.length > 0 && (
          <details open={node.kind === 'source' || node.kind === 'column'}>
            <summary>Downstream impact ({impacts.length})</summary>
            <ul>
              {impacts.map((item) => (
                <li key={item.id}>
                  <button type="button" onClick={() => onSelect(item.id)}>
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
        {node.inputs?.length ? (
          <details>
            <summary>Database inputs ({node.inputs.length})</summary>
            <ul>
              {node.inputs.map((field) => (
                <li key={field}>
                  <code>{field}</code>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
        {node.relationships?.length ? (
          <details>
            <summary>Recorded relationships</summary>
            <ul>
              {node.relationships.map((item) => (
                <li key={item.column}>
                  {item.column} → {item.table}.{item.target} · {count(item.orphans)} unmatched
                </li>
              ))}
            </ul>
          </details>
        ) : null}
        {sql && (
          <details>
            <summary>Inspect SQL</summary>
            <pre tabIndex={0}>
              <code>{sql}</code>
            </pre>
          </details>
        )}
        {node.kind === 'dataset' && Object.keys(data.quality_notes).length > 0 && (
          <details>
            <summary>Import quality notes</summary>
            <ul>
              {Object.entries(data.quality_notes).map(([key, value]) => (
                <li key={key}>
                  {words(key)} · {typeof value === 'number' ? count(value) : String(value)}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </aside>
  )
}

function Sample({ dataset, file }: { dataset: string; file: string }) {
  const [open, setOpen] = useState(false)
  const sample = useQuery({
    queryKey: ['lineage-preview', dataset, file],
    queryFn: ({ signal }) =>
      request<{ filename: string; columns: string[]; rows: string[][] }>(
        graphUrl + '/preview/' + file + '?' + new URLSearchParams({ dataset }),
        signal,
      ),
    enabled: open,
  })
  return (
    <>
      <Button size="small" onClick={() => setOpen(true)}>
        <FileText size={14} />
        Preview source CSV
      </Button>
      <Modal
        open={open}
        onOpenChange={setOpen}
        title={sample.data?.filename ?? 'Source file preview'}
        description="First eight rows from the file matched to the imported SHA-256 checksum."
        className="intelligence-page lineage-preview"
      >
        {sample.isPending ? (
          <p className="lineage-muted" role="status">
            Checking the source file…
          </p>
        ) : sample.isError ? (
          <p className="lineage-muted" role="alert">
            {sample.error.message}
          </p>
        ) : (
          <div
            className="lineage-preview-scroll"
            role="region"
            tabIndex={0}
            aria-label="Source rows"
          >
            <table className="scenario-table">
              <thead>
                <tr>
                  {sample.data.columns.map((column) => (
                    <th key={column} scope="col">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sample.data.rows.map((row, index) => (
                  <tr key={index}>
                    {row.map((value, i) => (
                      <td key={sample.data.columns[i]}>{value || '—'}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>
    </>
  )
}
