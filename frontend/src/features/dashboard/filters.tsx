import { useQuery } from '@tanstack/react-query'
import { CalendarDays, Check, ChevronDown, ListFilter, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/dialog'
import {
  defaultDataset,
  filterKeys,
  optionsQuery,
  request,
  type DatasetInfo,
  type FilterKey,
  type Filters,
  type Period,
  type Seller,
} from '@/lib/api'
import { dateOffset, lastYearStart, laterDate, prettyDate, words } from '@/lib/format'

const filterLabels: Record<FilterKey, string> = {
  category: 'Product category',
  state: 'Customer state',
  status: 'Order status',
  payment: 'Payment method',
  seller: 'Seller',
  product: 'Product',
}

export function useDashboardFilters() {
  const [params, setParams] = useSearchParams()
  const filters: Filters = { dataset: params.get('dataset') || defaultDataset }
  for (const key of ['start', 'end', ...filterKeys] as const) {
    const value = params.get(key)
    if (value) filters[key] = value
  }

  function update(updates: Filters) {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(updates)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setParams(next)
  }
  return { filters, update }
}

function SellerPicker({
  selected,
  datasetId,
  onChange,
}: {
  selected?: string
  datasetId: string
  onChange: (value: string) => void
}) {
  const [input, setInput] = useState('')
  const [search, setSearch] = useState('')
  useEffect(() => {
    const id = window.setTimeout(() => setSearch(input.trim()), 250)
    return () => window.clearTimeout(id)
  }, [input])
  const sellers = useQuery({
    queryKey: ['sellers', datasetId, search],
    queryFn: ({ signal }) =>
      request<Seller[]>(
        '/api/dashboard/sellers?' + new URLSearchParams({ q: search, dataset: datasetId }),
        signal,
      ),
    enabled: search.length >= 2,
  })
  return (
    <div className="seller-picker">
      <label className="form-field">
        Seller search
        <input
          placeholder="Enter a city or seller ID"
          value={input}
          maxLength={80}
          onChange={(event) => setInput(event.target.value)}
        />
      </label>
      {selected && (
        <div className="seller-selected">
          <code>{selected}</code>
          <Button
            size="icon"
            variant="ghost"
            aria-label="Remove seller"
            onClick={() => onChange('')}
          >
            <X size={15} />
          </Button>
        </div>
      )}
      {input.trim().length >= 2 && search === input.trim() && (
        <div className="seller-results" aria-label="Matching sellers">
          {sellers.isPending ? (
            <p>Searching sellers…</p>
          ) : sellers.isError ? (
            <p>Seller search is unavailable.</p>
          ) : sellers.data.length ? (
            sellers.data.map(({ value, city, state }) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  onChange(value)
                  setInput('')
                }}
              >
                <span>
                  {words(city)} · {state}
                </span>
                <code>{value.slice(0, 12)}…</code>
              </button>
            ))
          ) : (
            <p>No sellers match.</p>
          )}
        </div>
      )}
    </div>
  )
}

export function FilterToolbar({
  coverage,
  dataset,
  filters,
  update,
}: {
  coverage: Period
  dataset: DatasetInfo
  filters: Filters
  update: (values: Filters) => void
}) {
  const [dialog, setDialog] = useState<'dates' | 'filters' | null>(null)
  const [draft, setDraft] = useState<Filters>({})
  const options = useQuery({
    ...optionsQuery(dataset.id),
    enabled: dialog === 'filters' || !!filters.category,
  })
  const active = filterKeys.filter((key) => filters[key])
  const start = filters.start ?? coverage.start
  const end = filters.end ?? coverage.end
  const full = start === coverage.start && end === coverage.end

  function open(which: 'dates' | 'filters') {
    const selection = { ...filters }
    delete selection.dataset
    setDraft({ ...selection, start, end })
    setDialog(which)
  }

  function valueLabel(key: FilterKey) {
    if (key === 'category')
      return words(
        options.data?.categories.find(({ value }) => value === filters[key])?.label ??
          filters[key]!,
      )
    if (key === 'seller' || key === 'product') return filters[key]?.slice(0, 10) + '…'
    if (key === 'state') return filters[key]
    return words(filters[key]!)
  }

  return (
    <>
      <div className="toolbar-actions">
        <Button
          onClick={() => open('dates')}
          className="date-button"
          aria-label="Change date range"
        >
          <CalendarDays size={16} />
          <span>{full ? 'Full date range' : prettyDate(start) + ' – ' + prettyDate(end)}</span>
          <ChevronDown className="chevron" size={13} />
        </Button>
        <Button variant="default" onClick={() => open('filters')}>
          <ListFilter size={16} /> Filters
          {active.length > 0 && <span className="filter-count">{active.length}</span>}
        </Button>
      </div>
      {!!active.length && (
        <div className="filter-chips" aria-label="Active filters">
          {active.map((key) => (
            <button
              key={key}
              onClick={() => update({ [key]: '' })}
              aria-label={'Remove ' + filterLabels[key].toLowerCase() + ' filter'}
            >
              {filterLabels[key]} · {valueLabel(key)} <X size={13} />
            </button>
          ))}
          <button
            className="clear-chips"
            onClick={() => update(Object.fromEntries(filterKeys.map((key) => [key, ''])))}
          >
            Clear filters
          </button>
        </div>
      )}
      <Modal
        open={dialog === 'dates'}
        onOpenChange={(shown) => {
          if (!shown) setDialog(null)
        }}
        title="Date range"
        description="Presets end on the latest order date in this dataset."
      >
        <form
          onSubmit={(event) => {
            event.preventDefault()
            update({
              start: draft.start === coverage.start ? '' : draft.start,
              end: draft.end === coverage.end ? '' : draft.end,
            })
            setDialog(null)
          }}
        >
          <div className="date-presets">
            <Button size="small" onClick={() => setDraft({ ...draft, ...coverage })}>
              Full history
            </Button>
            {[7, 30, 90].map((days) => (
              <Button
                size="small"
                onClick={() =>
                  setDraft({
                    ...draft,
                    start: laterDate(coverage.start, dateOffset(coverage.end, 1 - days)),
                    end: coverage.end,
                  })
                }
                key={days}
              >
                Last {days} days
              </Button>
            ))}
            <Button
              size="small"
              onClick={() =>
                setDraft({
                  ...draft,
                  start: laterDate(coverage.start, lastYearStart(coverage.end)),
                  end: coverage.end,
                })
              }
            >
              Last 12 months
            </Button>
            <Button
              size="small"
              onClick={() =>
                setDraft({
                  ...draft,
                  start: laterDate(coverage.start, coverage.end.slice(0, 4) + '-01-01'),
                  end: coverage.end,
                })
              }
            >
              Year to date
            </Button>
          </div>
          <div className="form-grid">
            <label className="form-field">
              Start date
              <input
                required
                type="date"
                min={coverage.start}
                max={draft.end || coverage.end}
                value={draft.start}
                onChange={(event) => setDraft({ ...draft, start: event.target.value })}
              />
            </label>
            <label className="form-field">
              End date
              <input
                required
                type="date"
                min={draft.start || coverage.start}
                max={coverage.end}
                value={draft.end}
                onChange={(event) => setDraft({ ...draft, end: event.target.value })}
              />
            </label>
          </div>
          <div className="dialog-actions">
            <Button type="submit" variant="default">
              <Check size={15} /> Apply date range
            </Button>
          </div>
        </form>
      </Modal>
      <Modal
        open={dialog === 'filters'}
        onOpenChange={(shown) => {
          if (!shown) setDialog(null)
        }}
        title="Dashboard filters"
        description="Category, seller, and product filters restrict the line items included in sales."
      >
        <form
          onSubmit={(event) => {
            event.preventDefault()
            update(draft)
            setDialog(null)
          }}
        >
          {options.isError && (
            <p role="alert" className="subtle">
              {options.error.message}
            </p>
          )}
          <div className="form-grid">
            {(
              [
                [
                  'category',
                  options.data?.categories.map(({ value, label }) => [value, words(label)]),
                ],
                ['state', options.data?.states.map((value) => [value, value])],
                ['status', options.data?.statuses.map((value) => [value, words(value)])],
                ['payment', options.data?.payments.map((value) => [value, words(value)])],
              ] as const
            ).map(([key, values]) => (
              <label className="form-field" key={key}>
                {filterLabels[key]}
                <select
                  aria-label={filterLabels[key]}
                  value={draft[key] ?? ''}
                  disabled={!values?.length}
                  onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
                >
                  <option value="">All</option>
                  {values?.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          {dataset.capabilities.sellers && (
            <SellerPicker
              datasetId={dataset.id}
              selected={draft.seller}
              onChange={(seller) => setDraft({ ...draft, seller })}
            />
          )}
          <div className="dialog-actions">
            <Button
              onClick={() =>
                setDraft({
                  start: draft.start,
                  end: draft.end,
                  ...Object.fromEntries(filterKeys.map((key) => [key, ''])),
                })
              }
            >
              Reset
            </Button>
            <Button type="submit" variant="default">
              <Check size={15} /> Apply filters
            </Button>
          </div>
        </form>
      </Modal>
    </>
  )
}
