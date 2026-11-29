import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowUpRight, Bookmark, Bot, Code2, Download, Send, Trash2 } from 'lucide-react'
import { lazy, Suspense, useState, type FormEvent } from 'react'
import { DashboardSkeleton, PageState } from '@/components/PageState'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/dialog'
import { ProvenanceBadge } from '@/features/datasets/Source'
import { useActiveDataset } from '@/features/datasets/active'
import { WorkspaceTable, type Cell, type Row } from '@/features/workspace/table'
import { request, sendJson, type DatasetInfo, type Period } from '@/lib/api'
import { count, fixed, money, prettyDate, shortMoney } from '@/lib/format'

const Plot = lazy(() => import('@/features/workspace/Plot'))
const calendarMonth = new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' })
type Suggestion = { intent: string; question: string }
type Result = {
  source: Pick<DatasetInfo, 'id' | 'name' | 'provenance' | 'source' | 'currency' | 'imported_at'>
  intent: string
  title: string
  mode: 'templates' | 'openai' | 'ollama'
  fallback?: string
  definition: string
  summary: string
  period: Period
  columns: { key: string; label: string }[]
  rows: Row[]
  unit: 'currency' | 'percent' | 'usd-millions'
  chart: 'bar' | 'line'
  sql: string
  parameters: Record<string, Cell>
  suggestions: Suggestion[]
}
type Saved = { id: string; question: string; created_at: string }
type Turn = Saved & { result: Result }
type Library = {
  provider: string | null
  suggestions: Suggestion[]
  history: Turn[]
  saved: Saved[]
}
type Clarification = { clarification: string; suggestions: Suggestion[]; fallback?: string }

export default function Assistant() {
  const source = useActiveDataset()
  return (
    <div className="page intelligence-page assistant-page">
      <header className="page-heading">
        <div>
          {source.data && (
            <div className="page-context">
              <ProvenanceBadge dataset={source.data} />
              <strong>{source.data.name}</strong>
            </div>
          )}
          <h1>AI Business Assistant</h1>
          <p>Ask a question about the selected dataset and inspect the query behind the answer.</p>
        </div>
      </header>
      {source.isPending ? (
        <DashboardSkeleton />
      ) : source.isError ? (
        <PageState title="Dataset unavailable" error={source.error} retry={source.refetch} />
      ) : source.data.ready && source.data.coverage ? (
        <AssistantWorkspace
          key={source.data.id}
          source={source.data}
          coverage={source.data.coverage}
        />
      ) : (
        <PageState
          title="Choose an imported dataset"
          description="The assistant needs an imported snapshot to run an analysis."
        />
      )}
    </div>
  )
}

function AssistantWorkspace({ source, coverage }: { source: DatasetInfo; coverage: Period }) {
  const cache = useQueryClient()
  const key = ['business-assistant', source.id]
  const library = useQuery({
    queryKey: key,
    queryFn: ({ signal }) =>
      request<Library>('/api/assistant?' + new URLSearchParams({ dataset: source.id }), signal),
  })
  const [question, setQuestion] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [useModel, setUseModel] = useState(false)
  const [focus, setFocus] = useState<string>()
  const turns = library.data?.history ?? []
  const active = turns.find(({ id }) => id === focus) ?? turns[0]
  const ask = useMutation({
    mutationFn: (prompt: string) =>
      sendJson<Turn | Clarification>('/api/assistant/ask', {
        dataset: source.id,
        question: prompt,
        start: start || null,
        end: end || null,
        previous_turn: active?.id,
        use_model: useModel,
      }),
    onSuccess: (response) => {
      if ('clarification' in response) return
      setFocus(response.id)
      setQuestion('')
      cache.setQueryData<Library>(
        key,
        (previous) =>
          previous && { ...previous, history: [response, ...previous.history].slice(0, 20) },
      )
    },
  })
  const savedQuestion = useMutation({
    mutationFn: (prompt: string) =>
      sendJson('/api/assistant/saved', { dataset: source.id, question: prompt }),
    onSuccess: () => cache.invalidateQueries({ queryKey: key }),
  })
  const deleteSaved = useMutation({
    mutationFn: async (id: string) => {
      const response = await fetch('/api/assistant/saved/' + id, { method: 'DELETE' })
      if (!response.ok) throw new Error('The saved question could not be removed.')
    },
    onSuccess: () => cache.invalidateQueries({ queryKey: key }),
  })

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (question.trim().length >= 3 && !ask.isPending) ask.mutate(question.trim())
  }

  if (library.isPending) return <DashboardSkeleton />
  if (library.isError)
    return <PageState title="Assistant unavailable" error={library.error} retry={library.refetch} />
  const unsure = ask.data && 'clarification' in ask.data ? ask.data : null
  const next = unsure?.suggestions ?? active?.result.suggestions ?? library.data.suggestions
  return (
    <div className="assistant-grid">
      <aside className="assistant-sidebar">
        <section className="panel assistant-suggestions">
          <header className="panel-header">
            <div>
              <h2>Suggested questions</h2>
              <p>Available for {source.name}</p>
            </div>
          </header>
          <ul>
            {library.data.suggestions.map((option) => (
              <li key={option.intent}>
                <button
                  type="button"
                  disabled={ask.isPending}
                  onClick={() => ask.mutate(option.question)}
                >
                  <span>{option.question}</span>
                  <ArrowUpRight size={13} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section className="panel assistant-suggestions">
          <header className="panel-header">
            <div>
              <h2>Saved questions</h2>
              <p>Private to your account</p>
            </div>
          </header>
          {library.data.saved.length ? (
            <ul>
              {library.data.saved.map((entry) => (
                <li key={entry.id} className="assistant-saved">
                  <button
                    type="button"
                    disabled={ask.isPending}
                    onClick={() => ask.mutate(entry.question)}
                  >
                    {entry.question}
                  </button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={'Remove ' + entry.question}
                    disabled={deleteSaved.isPending}
                    onClick={() => deleteSaved.mutate(entry.id)}
                  >
                    <Trash2 size={14} />
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="workspace-note subtle">Save a question from a result to find it here.</p>
          )}
          {(deleteSaved.error || savedQuestion.error) && (
            <p className="workspace-note" role="alert">
              {(deleteSaved.error ?? savedQuestion.error)?.message}
            </p>
          )}
        </section>
      </aside>
      <div className="assistant-main">
        <section className="panel assistant-composer">
          <form onSubmit={submit}>
            <div className="assistant-scope">
              <label className="form-field">
                From
                <input
                  type="date"
                  min={coverage.start}
                  max={end || coverage.end}
                  value={start}
                  onChange={(event) => setStart(event.target.value)}
                />
              </label>
              <label className="form-field">
                Through
                <input
                  type="date"
                  min={start || coverage.start}
                  max={coverage.end}
                  value={end}
                  onChange={(event) => setEnd(event.target.value)}
                />
              </label>
              <span className="subtle">
                {prettyDate(coverage.start)} – {prettyDate(coverage.end)}
              </span>
            </div>
            <label className="form-field">
              Ask a business question
              <textarea
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                rows={3}
                maxLength={500}
                required
                placeholder={library.data.suggestions[0]?.question}
              />
            </label>
            <div className="assistant-submit">
              {library.data.provider ? (
                <label className="assistant-model">
                  <input
                    type="checkbox"
                    checked={useModel}
                    onChange={(event) => setUseModel(event.target.checked)}
                  />
                  Use {library.data.provider === 'openai' ? 'OpenAI' : 'Ollama'} for this question
                </label>
              ) : (
                <span className="subtle">Approved analytical templates</span>
              )}
              <Button
                variant="default"
                type="submit"
                disabled={ask.isPending || question.trim().length < 3}
              >
                <Send size={15} />
                Ask assistant
              </Button>
            </div>
          </form>
        </section>
        {ask.isPending && (
          <div className="panel assistant-status" role="status">
            <Bot size={18} />
            Running a dataset-scoped analysis…
          </div>
        )}
        {ask.error && (
          <p className="panel assistant-status" role="alert">
            {ask.error.message}
          </p>
        )}
        {unsure && (
          <div className="panel assistant-status" role="status">
            {unsure.clarification} {unsure.fallback}
          </div>
        )}
        {active && (
          <AssistantResult
            turn={active}
            key={active.id}
            saved={library.data.saved.some(({ question: saved }) => saved === active.question)}
            saving={savedQuestion.isPending}
            onSave={() => savedQuestion.mutate(active.question)}
          />
        )}
        {next.length > 0 && (active || unsure) && (
          <div className="assistant-followups" aria-label="Follow-up questions">
            {next.slice(0, 3).map((option) => (
              <Button
                key={option.intent}
                disabled={ask.isPending}
                size="small"
                onClick={() => ask.mutate(option.question)}
              >
                {option.question}
              </Button>
            ))}
          </div>
        )}
      </div>
      <aside className="panel assistant-history assistant-suggestions">
        <header className="panel-header">
          <div>
            <h2>Analysis history</h2>
            <p>Recent questions for this dataset</p>
          </div>
        </header>
        {turns.length ? (
          <ul>
            {turns.map((turn) => (
              <li key={turn.id}>
                <button
                  type="button"
                  aria-pressed={turn.id === active?.id}
                  onClick={() => setFocus(turn.id)}
                >
                  <span>
                    {turn.question}
                    <small>{prettyDate(turn.created_at)}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="workspace-note subtle">Your completed analyses will appear here.</p>
        )}
      </aside>
    </div>
  )
}

function AssistantResult({
  turn,
  onSave,
  saved,
  saving,
}: {
  turn: Turn
  onSave: () => void
  saved: boolean
  saving: boolean
}) {
  const [inspect, setInspect] = useState(false)
  const data = turn.result
  const displayLabel = (value: Cell) =>
    data.intent === 'comparison' && typeof value === 'number'
      ? calendarMonth.format(new Date(Date.UTC(2020, value - 1, 1)))
      : String(value ?? '—')
  function displayValue(value: Cell, key: string) {
    if (value == null) return '—'
    if (typeof value !== 'number') return value
    if (key === 'value' && data.unit === 'percent') return fixed(value) + '%'
    if (key === 'value' && data.unit === 'usd-millions') return shortMoney(value * 1_000_000, 'USD')
    if (['sales', 'expected', 'value', 'comparison'].includes(key))
      return money(value, data.source.currency)
    return key === 'z' ? fixed(value) : count(value)
  }
  const plotted = data.intent === 'comparison' ? data.columns.slice(1, 3) : data.columns.slice(1, 2)
  const plottedRows = data.rows.slice(0, data.chart === 'bar' ? 15 : 50)
  return (
    <>
      <section className="panel assistant-result">
        <header className="panel-header">
          <div>
            <h2>{data.title}</h2>
            <p>{turn.question}</p>
          </div>
          <div className="assistant-result-actions">
            <Button size="small" disabled={saved || saving} onClick={onSave}>
              <Bookmark size={14} />
              {saved ? 'Saved' : 'Save question'}
            </Button>
            <Button
              size="small"
              className="assistant-inspect-desktop"
              onClick={() => setInspect(true)}
            >
              <Code2 size={14} />
              Inspect SQL
            </Button>
            <a
              className="button button-small button-outline"
              href={'/api/assistant/history/' + turn.id + '/export/csv'}
              download
            >
              <Download size={14} />
              CSV
            </a>
          </div>
        </header>
        <div className="assistant-result-summary">
          <p>{data.summary}</p>
          <span>
            {data.mode === 'templates'
              ? 'Template analysis'
              : (data.mode === 'openai' ? 'OpenAI' : 'Ollama') + ' query plan'}{' '}
            · {data.source.name}
          </span>
          {data.fallback && <p className="subtle">{data.fallback} Used a template instead.</p>}
          <p className="subtle">{data.definition}</p>
          <p className="subtle">
            {prettyDate(data.period.start)} – {prettyDate(data.period.end)}
          </p>
        </div>
        <details className="assistant-inspect-mobile assistant-sql">
          <summary>Inspect SQL</summary>
          <QueryCode data={data} />
        </details>
        {data.rows.length > 0 && (
          <Suspense
            fallback={
              <div className="workspace-canvas skeleton" aria-label="Loading result chart" />
            }
          >
            <Plot
              appearance="command"
              title={data.title + ' chart'}
              labels={plottedRows.map((row) => displayLabel(row.label))}
              currency={data.unit === 'percent' ? undefined : data.source.currency}
              unit={data.unit === 'percent' ? '%' : undefined}
              traces={plotted.map(({ key, label }) => ({
                label,
                type: data.chart,
                values: plottedRows.map((row) =>
                  typeof row[key] === 'number'
                    ? row[key] * (data.unit === 'usd-millions' ? 1_000_000 : 1)
                    : null,
                ),
              }))}
            />
          </Suspense>
        )}
      </section>
      <WorkspaceTable
        title="Query results"
        note={data.definition}
        rows={data.rows}
        period={data.period}
        columns={data.columns.map(({ key, label }) => ({
          key,
          label,
          format: key === 'label' ? displayLabel : (value) => displayValue(value, key),
        }))}
      />
      <Modal
        open={inspect}
        onOpenChange={setInspect}
        className="assistant-sql command-plot-dialog"
        title="Inspect SQL"
        description={
          'Approved query for ' + data.source.name + '. Parameters are bound independently.'
        }
      >
        <QueryCode data={data} />
      </Modal>
    </>
  )
}

function QueryCode({ data }: { data: Turn['result'] }) {
  return (
    <>
      <pre tabIndex={0}>
        <code>{data.sql}</code>
      </pre>
      <h3>Bound parameters</h3>
      <pre tabIndex={0}>
        <code>{JSON.stringify(data.parameters, null, 2)}</code>
      </pre>
    </>
  )
}
