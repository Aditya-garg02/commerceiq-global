import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, RotateCcw, Save, Trash2 } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { DashboardSkeleton, PageState } from '@/components/PageState'
import { Button } from '@/components/ui/button'
import { useActiveDataset, selectionSearch } from '@/features/datasets/active'
import { ProvenanceBadge } from '@/features/datasets/Source'
import { ScenarioKpis, ScenarioResults } from '@/features/workspace/ScenarioResults'
import {
  assumptions,
  defaults,
  inputKeys,
  inputs,
  invalid,
  minimum,
  type Baseline,
  type Input,
  type Inputs,
  type Result,
  type Saved,
  type SavedSummary,
} from '@/features/workspace/scenarios'
import { request, sendJson, type DatasetInfo, type Period } from '@/lib/api'
import { count, fixed, money, prettyDate } from '@/lib/format'

type Scope = { start: string; end: string; category: string }
const root = '/api/scenarios'

export default function Scenario() {
  const source = useActiveDataset()
  return (
    <div className="page intelligence-page scenario-page">
      <header className="page-heading">
        <div>
          {source.data && (
            <div className="page-context">
              <ProvenanceBadge dataset={source.data} />
              <strong>{source.data.name}</strong>
            </div>
          )}
          <h1>What-If Business Simulator</h1>
          <p>Model how changes in price, unit costs, and demand affect profit.</p>
        </div>
        <span className="scenario-mode">Scenario estimates</span>
      </header>
      {source.isPending ? (
        <DashboardSkeleton />
      ) : source.isError ? (
        <PageState title="Dataset unavailable" error={source.error} retry={source.refetch} />
      ) : source.data.kind === 'market' ? (
        <section className="panel page-state">
          <h2>Choose a transaction dataset</h2>
          <p>
            UNCTAD reports annual market totals. Unit economics require order and product records.
          </p>
          <a className="text-link" href={'/datasets' + selectionSearch(source.data.id)}>
            View source details
          </a>
        </section>
      ) : source.data.ready && source.data.coverage ? (
        <ScenarioWorkspace
          key={source.data.id}
          source={source.data}
          coverage={source.data.coverage}
        />
      ) : (
        <PageState
          title="Choose an imported dataset"
          description="Import order and product records to build a reference."
        />
      )}
    </div>
  )
}

function ScenarioWorkspace({ source, coverage }: { source: DatasetInfo; coverage: Period }) {
  const [scope, setScope] = useState<Scope>({ ...coverage, category: '' })
  const [draft, setDraft] = useState(scope)
  const [loaded, setLoaded] = useState<Saved>()
  const [copied, setCopied] = useState<Inputs>()
  const baseline = useQuery({
    queryKey: ['scenario-baseline', source.id, scope],
    queryFn: ({ signal }) => {
      const query = new URLSearchParams({ dataset: source.id, start: scope.start, end: scope.end })
      if (scope.category) query.set('category', scope.category)
      return request<Baseline>(root + '/baseline?' + query, signal)
    },
    staleTime: 60_000,
  })
  const shown = loaded?.snapshot.baseline ?? baseline.data
  function apply(event: FormEvent) {
    event.preventDefault()
    setScope(draft)
    setLoaded(undefined)
    setCopied(undefined)
  }
  function editCopy() {
    if (!loaded) return
    const next = {
      ...loaded.snapshot.baseline.period,
      category: loaded.snapshot.baseline.category ?? '',
    }
    setScope(next)
    setDraft(next)
    setCopied(
      Object.fromEntries(
        inputKeys.map((key) => [key, String(loaded.snapshot.assumptions[key] ?? '')]),
      ) as Inputs,
    )
    setLoaded(undefined)
  }
  return (
    <>
      <section className="panel scenario-scope">
        <form onSubmit={apply}>
          <label>
            Reference start
            <input
              type="date"
              value={draft.start}
              min={coverage.start}
              max={draft.end || coverage.end}
              required
              onChange={(event) => setDraft({ ...draft, start: event.target.value })}
            />
          </label>
          <label>
            Reference end
            <input
              type="date"
              value={draft.end}
              min={draft.start || coverage.start}
              max={coverage.end}
              required
              onChange={(event) => setDraft({ ...draft, end: event.target.value })}
            />
          </label>
          {source.capabilities.categories && (
            <label>
              Product category
              <select
                value={draft.category}
                disabled={baseline.isPending}
                onChange={(event) => setDraft({ ...draft, category: event.target.value })}
              >
                <option value="">All categories</option>
                {(baseline.data?.categories ?? (draft.category ? [draft.category] : [])).map(
                  (category) => (
                    <option key={category}>{category}</option>
                  ),
                )}
              </select>
            </label>
          )}
          <Button type="submit" size="small">
            Apply reference
          </Button>
        </form>
        {shown && (
          <div className="scenario-observed">
            <p>
              <strong>{count(shown.reference.units)}</strong> recorded units
            </p>
            <p>
              <strong>
                {shown.observed.sales === null
                  ? '—'
                  : money(shown.observed.sales, shown.source.currency)}
              </strong>{' '}
              recorded merchandise sales
            </p>
            {shown.reference.returning_share != null && (
              <p>
                <strong>{fixed(Number(shown.reference.returning_share))}%</strong> units from repeat
                buyers
              </p>
            )}
            <p>
              {prettyDate(shown.period.start)} – {prettyDate(shown.period.end)}
              {shown.category && ' · ' + shown.category}
            </p>
            {shown.source.imported_at && <p>Imported {prettyDate(shown.source.imported_at)}</p>}
          </div>
        )}
      </section>
      {loaded ? (
        <div className="scenario-grid">
          <div className="scenario-stack">
            <section className="panel scenario-library">
              <header className="panel-header">
                <div>
                  <h2>{loaded.name}</h2>
                  <p>Saved reference and assumptions</p>
                </div>
              </header>
              <ul className="scenario-saved-inputs">
                {inputKeys.map((key) => {
                  const value = loaded.snapshot.assumptions[key]
                  return (
                    <li key={key}>
                      <span>{inputs[key].label}</span>
                      <strong>
                        {value == null
                          ? 'Reference'
                          : fixed(Number(value)) + (inputs[key].unit === '%' ? '%' : '')}
                      </strong>
                    </li>
                  )
                })}
              </ul>
              <div className="scenario-library-actions">
                <Button size="small" onClick={editCopy}>
                  Edit as draft
                </Button>
              </div>
            </section>
            <Library dataset={source.id} onLoad={setLoaded} selected={loaded.id} />
          </div>
          <div className="scenario-stack">
            <div className="panel scenario-saved-heading">
              <span>Saved scenario · {loaded.name}</span>
              <div className="scenario-result-actions">
                {(['csv', 'pdf'] as const).map((ext) => (
                  <a
                    key={ext}
                    className="button button-small button-outline"
                    href={root + '/' + loaded.id + '/export/' + ext}
                  >
                    {ext.toUpperCase()}
                  </a>
                ))}
              </div>
            </div>
            <ScenarioResults
              result={loaded.snapshot.result}
              currency={loaded.snapshot.baseline.source.currency}
            />
          </div>
          <ScenarioKpis
            result={loaded.snapshot.result}
            currency={loaded.snapshot.baseline.source.currency}
          />
        </div>
      ) : baseline.isPending ? (
        <DashboardSkeleton />
      ) : baseline.isError ? (
        <PageState title="Reference unavailable" error={baseline.error} retry={baseline.refetch} />
      ) : (
        <Draft
          key={JSON.stringify(scope)}
          baseline={baseline.data}
          initial={copied ?? defaults}
          onLoad={setLoaded}
        />
      )}
    </>
  )
}

function Draft({
  baseline,
  initial,
  onLoad,
}: {
  baseline: Baseline
  initial: Inputs
  onLoad: (saved: Saved) => void
}) {
  const [values, setValues] = useState(initial)
  const [debounced, setDebounced] = useState(values)
  const [name, setName] = useState('')
  const [notice, setNotice] = useState('')
  const dataset = baseline.source.id
  const currency = baseline.source.currency
  const cache = useQueryClient()
  const valid = !inputKeys.some((key) => invalid(key, values[key]))
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(values), 170)
    return () => window.clearTimeout(timer)
  }, [values])
  const calculation = useQuery({
    queryKey: ['scenario-calculation', baseline.reference, debounced],
    queryFn: () =>
      sendJson<Result>(root + '/calculate', {
        reference: baseline.reference,
        assumptions: assumptions(debounced),
      }),
    enabled: valid && debounced === values,
    placeholderData: keepPreviousData,
    gcTime: 30_000,
  })
  const payload = {
    name: name.trim() || 'Scenario analysis',
    dataset,
    ...baseline.period,
    category: baseline.category,
    assumptions: assumptions(values),
  }
  const save = useMutation({
    mutationFn: () => sendJson<Saved>(root, payload),
    onSuccess: () => {
      setNotice('Scenario saved.')
      void cache.invalidateQueries({ queryKey: ['scenario-library', dataset] })
    },
  })
  const download = useMutation({
    mutationFn: async (extension: 'csv' | 'pdf') => {
      const response = await fetch(root + '/export/' + extension, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!response.ok) throw new Error('The scenario report could not be generated.')
      const url = URL.createObjectURL(await response.blob())
      const file = document.createElement('a')
      file.href = url
      file.download =
        response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1] ??
        'commerceiq-simulation.' + extension
      file.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    },
  })
  const ready =
    valid &&
    values === debounced &&
    !!calculation.data &&
    !calculation.isPlaceholderData &&
    !calculation.isError
  const error = save.error ?? download.error ?? calculation.error
  return (
    <div className="scenario-grid">
      <div className="scenario-stack">
        <section className="panel scenario-config">
          <header className="panel-header">
            <div>
              <h2>Scenario inputs</h2>
              <p>{currency} · Per unit unless specified</p>
            </div>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Reset assumptions"
              title="Reset assumptions"
              onClick={() => {
                setValues(defaults)
                setNotice('')
                save.reset()
                download.reset()
              }}
            >
              <RotateCcw size={16} />
            </Button>
          </header>
          <div className="scenario-fields">
            {inputKeys.map((key) => (
              <ScenarioInput
                key={key}
                field={key}
                baseline={baseline}
                value={values[key]}
                onChange={(value) => {
                  setValues({ ...values, [key]: value })
                  setNotice('')
                }}
              />
            ))}
          </div>
        </section>
        <Library dataset={dataset} onLoad={onLoad} />
      </div>
      <div className="scenario-stack">
        <section className="panel scenario-actions">
          <form
            onSubmit={(event) => {
              event.preventDefault()
              if (ready && name.trim()) save.mutate()
            }}
          >
            <label>
              Scenario name
              <input
                type="text"
                value={name}
                maxLength={100}
                placeholder="Name this scenario"
                onChange={(event) => {
                  setName(event.target.value)
                  setNotice('')
                }}
              />
            </label>
            <Button
              type="submit"
              size="small"
              variant="default"
              disabled={!ready || !name.trim() || save.isPending}
            >
              <Save size={14} />
              Save scenario
            </Button>
            <div className="scenario-result-actions">
              <Button
                size="small"
                disabled={!ready || download.isPending}
                onClick={() => download.mutate('csv')}
              >
                <Download size={14} />
                CSV
              </Button>
              <Button
                size="small"
                disabled={!ready || download.isPending}
                onClick={() => download.mutate('pdf')}
              >
                <Download size={14} />
                PDF
              </Button>
            </div>
          </form>
          <p role="status">
            {notice || (valid && !ready ? 'Updating estimates…' : 'Modeled outcomes for planning')}
          </p>
          {error && <p role="alert">{error.message}</p>}
        </section>
        {baseline.reference.units === 0 && (
          <p className="panel scenario-note">
            No recorded units in these dates and category. Enter price and demand to model a
            scenario.
          </p>
        )}
        {!valid && (
          <p className="panel scenario-note" role="alert">
            Check the input ranges before updating the estimates.
          </p>
        )}
        {calculation.data && valid && (
          <ScenarioResults result={calculation.data} currency={currency} />
        )}
        {calculation.isPending && valid && (
          <div className="skeleton workspace-canvas" aria-label="Calculating estimates" />
        )}
        <details className="panel scenario-details">
          <summary>Reference and model assumptions</summary>
          <ul>
            {baseline.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
            <li>
              When list discounts are unavailable, modeled reference revenue starts at the observed
              selling price.
            </li>
            <li>
              A missing product cost or merchandise refund rate can use the stated scenario
              assumption in the reference. Without a refund rate, the model assumes 0%.
            </li>
            <li>
              Acquisition and retention changes adjust shares of reference demand. Sensitivity
              varies price and unit volume independently. The model holds unit costs constant.
            </li>
          </ul>
        </details>
      </div>
      {calculation.data && valid && <ScenarioKpis result={calculation.data} currency={currency} />}
    </div>
  )
}

function ScenarioInput({
  field,
  baseline,
  value,
  onChange,
}: {
  field: Input
  baseline: Baseline
  value: string
  onChange: (value: string) => void
}) {
  const spec = inputs[field]
  const referenceField = field === 'demand' ? 'units' : field
  const observed =
    referenceField in baseline.reference
      ? baseline.reference[referenceField as keyof Baseline['reference']]
      : null
  const fallback = observed ?? defaults[field]
  const min = minimum(field)
  const effective = Number(value || fallback)
  const adjustable = field === 'acquisition' || field === 'retention'
  const disabled = adjustable && baseline.reference.returning_share == null
  const isBudget = field === 'marketing' || field === 'fixed'
  const referenceRange = isBudget ? (baseline.observed.sales ?? 0) / 4 : Number(fallback) * 2
  const sliderMax = Math.min(
    spec.max,
    Math.max(100, spec.unit === '%' ? 0 : referenceRange, effective),
  )
  const sliderStep =
    spec.unit === '%' ? Math.max(spec.step, 1) : Math.max(1, Math.round(sliderMax / 120))
  const control = 'scenario-input-' + field
  const measured =
    spec.unit === 'money'
      ? money(Number(observed), baseline.source.currency)
      : fixed(Number(observed)) + (spec.unit === '%' ? '%' : '')
  const help =
    observed != null
      ? 'Recorded reference ' + measured
      : field === 'cost' || field === 'price'
        ? 'Enter an assumption'
        : disabled
          ? 'Requires a recorded buyer mix'
          : field === 'marketing'
            ? 'Assumed spend · optional'
            : field === 'discount' || field === 'refund'
              ? 'Unavailable from source · defaults to 0%'
              : 'Model assumption'
  return (
    <div className="scenario-input">
      <label htmlFor={control}>
        {spec.label}
        <input
          id={control}
          type="number"
          min={min}
          max={spec.max}
          step={field === 'demand' ? 1 : 'any'}
          disabled={disabled}
          aria-invalid={invalid(field, value)}
          aria-describedby={control + '-help'}
          placeholder={observed == null ? '—' : String(Number(Number(observed).toFixed(2)))}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
      <input
        type="range"
        aria-label={spec.label + ' slider'}
        disabled={disabled}
        min={min}
        max={sliderMax}
        step={sliderStep}
        value={Number.isFinite(effective) ? effective : min}
        onChange={(event) => onChange(event.target.value)}
      />
      <small id={control + '-help'}>{help}</small>
    </div>
  )
}

function Library({
  dataset,
  onLoad,
  selected,
}: {
  dataset: string
  onLoad: (saved: Saved) => void
  selected?: string
}) {
  const key = ['scenario-library', dataset]
  const cache = useQueryClient()
  const saved = useQuery({
    queryKey: key,
    queryFn: ({ signal }) =>
      request<SavedSummary[]>(root + '?' + new URLSearchParams({ dataset }), signal),
  })
  const open = useMutation({
    mutationFn: (id: string) => request<Saved>(root + '/' + id),
    onSuccess: onLoad,
  })
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const response = await fetch(root + '/' + id, { method: 'DELETE' })
      if (!response.ok) throw new Error('The saved scenario could not be removed.')
    },
    onSuccess: () => cache.invalidateQueries({ queryKey: key }),
  })
  const error = saved.error ?? open.error ?? remove.error
  return (
    <section className="panel scenario-library">
      <header className="panel-header">
        <div>
          <h2>Saved scenarios</h2>
          <p>Private to your account</p>
        </div>
      </header>
      {error && (
        <p className="scenario-note" role="alert">
          {error.message}
        </p>
      )}
      {saved.isPending ? (
        <p className="scenario-note" role="status">
          Loading saved scenarios…
        </p>
      ) : saved.data?.length ? (
        <ul>
          {saved.data.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                disabled={open.isPending}
                aria-pressed={entry.id === selected}
                onClick={() => open.mutate(entry.id)}
              >
                <strong>{entry.name}</strong>
                <span>
                  {entry.category ?? 'All categories'} · {prettyDate(entry.period.end)}
                </span>
              </button>
              {entry.id !== selected && (
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={remove.isPending}
                  aria-label={'Remove ' + entry.name}
                  onClick={() => remove.mutate(entry.id)}
                >
                  <Trash2 size={14} />
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="scenario-note">Save a draft to revisit its inputs and results.</p>
      )}
    </section>
  )
}
