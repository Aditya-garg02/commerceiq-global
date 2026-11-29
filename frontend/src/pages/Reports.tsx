import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, FileCheck2, Plus, Save } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { PageState } from '@/components/PageState'
import { LoadState, useWorkspace, WorkspaceHeading } from '@/features/workspace/selection'
import { WorkspaceTable, type Cell } from '@/features/workspace/table'
import { filterQueryString, request, sendJson, type Filters, type Period } from '@/lib/api'
import { count, prettyDate, words } from '@/lib/format'
import { models, type Model } from './Forecast'
import { grains, type Grain } from './Sales'

const Plot = lazy(() => import('@/features/workspace/Plot'))
type ChartType = 'none' | 'line' | 'bar'
type Format = 'pdf' | 'xlsx' | 'csv' | 'png'
type Definition = { type: string; label: string; columns: Record<string, string> }
type Config = {
  title: string
  report_type: string
  filters: Filters
  columns: string[] | null
  chart: ChartType
  grain: Grain
  forecast_model: Model
  horizon: number
}
type Preview = {
  title: string
  headings: string[]
  rows: Cell[][]
  row_count: number
  findings: string[]
  actions: string[]
  limitations: string[]
  scope: { name: string; currency: string; provenance: string; period: Period }
  chart: {
    type: 'line' | 'bar'
    label: string
    points: { label: string; value: number; estimate?: boolean }[]
  } | null
}
type Saved = {
  id: string
  dataset_id: string
  title: string
  configuration: Config
  created_at: string
}
type Run = {
  id: string
  dataset_id: string
  title: string
  format: Format
  filename: string
  created_at: string
}
type Library = { saved: Saved[]; history: Run[] }
const formats: [Format, string][] = [
  ['pdf', 'PDF'],
  ['xlsx', 'Excel'],
  ['csv', 'CSV'],
  ['png', 'PNG'],
]

function fileLink(id: string) {
  return '/api/reports/history/' + encodeURIComponent(id) + '/file'
}
function download(id: string, name: string) {
  const link = document.createElement('a')
  link.href = fileLink(id)
  link.download = name
  link.click()
}

export default function Reports() {
  const navigate = useNavigate()
  const cache = useQueryClient()
  const { dataset, filters, update } = useWorkspace()
  const source = dataset.data
  const [state, setState] = useState<Omit<Config, 'filters'>>({
    title: 'Executive sales summary',
    report_type: 'executive',
    columns: null,
    chart: 'line',
    grain: 'month',
    forecast_model: 'naive',
    horizon: 3,
  })
  const [notice, setNotice] = useState('')
  const choices = useQuery({
    queryKey: ['report-types'],
    queryFn: ({ signal }) => request<Definition[]>('/api/reports/options', signal),
  })
  const library = useQuery({
    queryKey: ['report-library'],
    queryFn: ({ signal }) => request<Library>('/api/reports', signal),
  })
  const config: Config = { ...state, title: state.title.trim(), filters }
  const definition = choices.data?.find((option) => option.type === state.report_type)
  const configured = Boolean(
    source?.ready && definition && config.title && state.horizon >= 1 && state.horizon <= 24,
  )
  const preview = useMutation({
    mutationFn: async (configuration: Config) => ({
      key: JSON.stringify(configuration),
      data: await sendJson<Preview>('/api/reports/preview', configuration),
    }),
    onMutate: () => setNotice(''),
  })
  const save = useMutation({
    mutationFn: (configuration: Config) => sendJson('/api/reports/saved', configuration),
    onMutate: () => setNotice(''),
    onSuccess: () => {
      setNotice('Configuration saved.')
      void cache.invalidateQueries({ queryKey: ['report-library'] })
    },
  })
  const generate = useMutation({
    mutationFn: ({ configuration, format }: { configuration: Config; format: Format }) =>
      sendJson<{ id: string; filename: string }>('/api/reports/export/' + format, configuration),
    onMutate: () => setNotice(''),
    onSuccess: ({ id, filename }) => {
      download(id, filename)
      setNotice('Report ready.')
      void cache.invalidateQueries({ queryKey: ['report-library'] })
    },
  })
  const visible = preview.data?.key === JSON.stringify(config) ? preview.data.data : null
  const pending = preview.isPending || save.isPending || generate.isPending
  const failure = preview.error ?? save.error ?? generate.error
  const selected = state.columns ?? Object.keys(definition?.columns ?? {})

  function load(record: Saved) {
    const { filters: savedFilters, ...configuration } = record.configuration
    navigate({ pathname: '/reports', search: '?' + filterQueryString(savedFilters) })
    setState(configuration)
    setNotice('Saved configuration loaded.')
    preview.reset()
  }

  return (
    <div className="page reports-page">
      <WorkspaceHeading
        title="Report builder"
        description="Prepare, save, and download reports for the active source."
        dataset={source}
        filters={filters}
        update={update}
      />
      <LoadState query={dataset} title="Dataset unavailable">
        {!source?.ready ? (
          <PageState title="This dataset is awaiting records" />
        ) : (
          <div className="report-layout">
            <section className="panel report-config">
              <header className="panel-header">
                <div>
                  <h2>Configuration</h2>
                  <p>Use the date and commerce filters above to set the report scope.</p>
                </div>
                <span className="panel-mark">
                  <FileCheck2 size={17} />
                </span>
              </header>
              <LoadState query={choices} title="Report options unavailable">
                <form
                  className="report-form"
                  onSubmit={(event) => {
                    event.preventDefault()
                    preview.mutate(config)
                  }}
                >
                  <label className="form-field">
                    Report title
                    <input
                      value={state.title}
                      maxLength={100}
                      required
                      onChange={(event) => setState({ ...state, title: event.target.value })}
                    />
                  </label>
                  <div className="form-grid">
                    <label className="form-field">
                      Report type
                      <select
                        value={state.report_type}
                        onChange={(event) => {
                          const type = event.target.value
                          const option = choices.data?.find((entry) => entry.type === type)
                          setState({
                            ...state,
                            report_type: type,
                            title: option?.label ?? state.title,
                            columns: null,
                            chart:
                              type === 'quality' || type === 'segmentation' || type === 'cohorts'
                                ? 'bar'
                                : 'line',
                          })
                        }}
                      >
                        {choices.data?.map((entry) => (
                          <option key={entry.type} value={entry.type}>
                            {entry.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="form-field">
                      Visualization
                      <select
                        value={state.chart}
                        onChange={(event) =>
                          setState({ ...state, chart: event.target.value as ChartType })
                        }
                      >
                        <option value="line">Line chart</option>
                        <option value="bar">Bar chart</option>
                        <option value="none">Table only</option>
                      </select>
                    </label>
                    {['sales', 'forecast'].includes(state.report_type) && (
                      <label className="form-field">
                        Time aggregation
                        <select
                          value={state.grain}
                          onChange={(event) =>
                            setState({ ...state, grain: event.target.value as Grain })
                          }
                        >
                          {grains.map(([key, label]) => (
                            <option key={key} value={key}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    {state.report_type === 'forecast' && (
                      <>
                        <label className="form-field">
                          Forecast model
                          <select
                            value={state.forecast_model}
                            onChange={(event) =>
                              setState({ ...state, forecast_model: event.target.value as Model })
                            }
                          >
                            {models.map(([key, label]) => (
                              <option key={key} value={key}>
                                {label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="form-field">
                          Forecast horizon
                          <input
                            type="number"
                            min={1}
                            max={24}
                            required
                            value={state.horizon || ''}
                            onChange={(event) =>
                              setState({ ...state, horizon: Number(event.target.value) })
                            }
                          />
                        </label>
                      </>
                    )}
                  </div>
                  <fieldset className="report-columns">
                    <legend>Report columns</legend>
                    <div>
                      {Object.entries(definition?.columns ?? {}).map(([key, label]) => (
                        <label key={key}>
                          <input
                            type="checkbox"
                            checked={selected.includes(key)}
                            disabled={selected.length === 1 && selected.includes(key)}
                            onChange={(event) =>
                              setState({
                                ...state,
                                columns: event.target.checked
                                  ? [...selected, key]
                                  : selected.filter((column) => column !== key),
                              })
                            }
                          />
                          {label}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  {state.report_type === 'quality' && (
                    <p className="subtle">Quality counts cover the complete imported source.</p>
                  )}
                  <div className="report-actions">
                    <Button type="submit" variant="default" disabled={!configured || pending}>
                      {preview.isPending ? 'Preparing…' : 'Preview report'}
                    </Button>
                    <Button disabled={!configured || pending} onClick={() => save.mutate(config)}>
                      <Save size={15} /> Save configuration
                    </Button>
                  </div>
                  <div className="report-actions" aria-label="Export formats">
                    {formats.map(([format, label]) => (
                      <Button
                        key={format}
                        size="small"
                        disabled={
                          !configured || pending || (format === 'png' && state.chart === 'none')
                        }
                        onClick={() => generate.mutate({ configuration: config, format })}
                      >
                        <Download size={14} />{' '}
                        {generate.isPending && generate.variables?.format === format
                          ? 'Generating…'
                          : label}
                      </Button>
                    ))}
                  </div>
                  {notice && (
                    <p className="success-copy" role="status">
                      {notice}
                    </p>
                  )}
                  {failure && (
                    <p className="upload-error" role="alert">
                      {failure.message}
                    </p>
                  )}
                </form>
              </LoadState>
            </section>
            <section className="panel report-library">
              <header className="panel-header">
                <div>
                  <h2>My reports</h2>
                  <p>Saved configurations and generated files.</p>
                </div>
              </header>
              <LoadState query={library} title="Report history unavailable">
                <div className="report-library-body">
                  <h3>Saved configurations</h3>
                  {library.data?.saved.map((record) => (
                    <button
                      key={record.id}
                      type="button"
                      className="library-row"
                      onClick={() => load(record)}
                      aria-label={'Load ' + record.title}
                    >
                      <span>
                        <strong>{record.title}</strong>
                        <small>
                          {record.dataset_id} · {prettyDate(record.created_at)}
                        </small>
                      </span>
                      <Plus size={16} />
                    </button>
                  ))}
                  {!library.data?.saved.length && (
                    <p className="subtle">Save a configuration to reuse it here.</p>
                  )}
                  <h3>Export history</h3>
                  {library.data?.history.map((record) => (
                    <a
                      className="library-row"
                      key={record.id}
                      href={fileLink(record.id)}
                      download={record.filename}
                      aria-label={'Download ' + record.title + ' ' + record.format}
                    >
                      <span>
                        <strong>{record.title}</strong>
                        <small>
                          {record.format.toUpperCase()} · {record.dataset_id} ·{' '}
                          {prettyDate(record.created_at)}
                        </small>
                      </span>
                      <Download size={16} />
                    </a>
                  ))}
                  {!library.data?.history.length && (
                    <p className="subtle">Generated files appear here.</p>
                  )}
                </div>
              </LoadState>
            </section>
          </div>
        )}
      </LoadState>
      {visible && (
        <div className="workspace-results report-preview">
          <section className="panel">
            <header className="panel-header">
              <div>
                <h2>Preview · {visible.title}</h2>
                <p>
                  {visible.scope.name} · {words(visible.scope.provenance)} data ·{' '}
                  {visible.scope.currency}
                </p>
              </div>
            </header>
            <p className="workspace-note subtle">
              {prettyDate(visible.scope.period.start)} – {prettyDate(visible.scope.period.end)} ·{' '}
              {count(visible.row_count)} rows
            </p>
            {visible.chart && (
              <Suspense
                fallback={
                  <p className="workspace-note" role="status">
                    Loading chart…
                  </p>
                }
              >
                <Plot
                  title={visible.chart.label}
                  labels={visible.chart.points.map((point) => point.label)}
                  traces={[
                    {
                      label: 'Source results',
                      values: visible.chart.points.map((point) =>
                        point.estimate ? null : point.value,
                      ),
                      type: visible.chart.type,
                    },
                    ...(visible.chart.points.some((point) => point.estimate)
                      ? [
                          {
                            label: 'Forecast estimates',
                            values: visible.chart.points.map((point) =>
                              point.estimate ? point.value : null,
                            ),
                            type: visible.chart.type,
                            dashed: true,
                          },
                        ]
                      : []),
                  ]}
                />
              </Suspense>
            )}
            <div className="report-findings">
              {(
                [
                  ['Findings', visible.findings],
                  ['Recommended actions', visible.actions],
                  ['Limitations', visible.limitations],
                ] as const
              ).map(
                ([name, items]) =>
                  items.length > 0 && (
                    <div key={name}>
                      <h3>{name}</h3>
                      <ul>
                        {items.map((note) => (
                          <li key={note}>{note}</li>
                        ))}
                      </ul>
                    </div>
                  ),
              )}
            </div>
          </section>
          <WorkspaceTable
            title="Detail preview"
            note="Showing the first 14 rows."
            rows={visible.rows.map((row) =>
              Object.fromEntries(row.map((value, index) => [String(index), value])),
            )}
            columns={visible.headings.map((label, index) => ({ key: String(index), label }))}
          />
        </div>
      )}
    </div>
  )
}
