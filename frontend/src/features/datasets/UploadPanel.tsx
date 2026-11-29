import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, FileUp } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { request, type Period, type Provenance } from '@/lib/api'
import { count, prettyDate } from '@/lib/format'
import { selectionSearch } from './active'

type Preview = {
  columns: string[]
  rows: string[][]
  sheets: string[]
  sheet: string | null
  message: string | null
  fields: { key: string; label: string; required: boolean }[]
}
type Validation = {
  valid: boolean
  source_rows: number
  order_count: number
  error_count: number
  errors: { row: number; message: string }[]
  coverage: Period | null
  dataset_id?: string
}
const matches = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
const aliases: Record<string, string[]> = {
  purchased_at: ['order_date', 'purchase_date'],
  status: ['order_status'],
  unit_price: ['price', 'net_unit_price'],
  promised_at: ['estimated_delivery_date'],
  delivered_at: ['delivered_on'],
}

export function UploadPanel() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [file, setFile] = useState<File>()
  const [preview, setPreview] = useState<Preview>()
  const [mapping, setMapping] = useState<Record<string, string>>({})
  const [name, setName] = useState('')
  const [currency, setCurrency] = useState('BRL')
  const [provenance, setProvenance] = useState<Provenance>('unverified')
  const [report, setReport] = useState<Validation>()
  const inspect = useMutation({
    mutationFn: ({ selected, sheet }: { selected: File; sheet?: string }) => {
      const content = new FormData()
      content.set('file', selected)
      if (sheet) content.set('sheet', sheet)
      return request<Preview>('/api/datasets/upload/preview', undefined, content)
    },
    onSuccess: (result) => {
      setPreview(result)
      const assignments: Record<string, string> = {}
      for (const field of result.fields) {
        const accepted = [field.key, matches(field.label), ...(aliases[field.key] ?? [])]
        const match = result.columns.find(
          (column) =>
            accepted.includes(matches(column)) && !Object.values(assignments).includes(column),
        )
        if (match) assignments[field.key] = match
      }
      setMapping(assignments)
    },
  })
  const validate = useMutation({
    mutationFn: (action: 'validate' | 'commit') => {
      if (!file || !preview) throw new Error('Choose and preview a file first.')
      const content = new FormData()
      content.set('file', file)
      content.set(
        'plan',
        JSON.stringify({ name: name.trim(), currency, provenance, mapping, sheet: preview.sheet }),
      )
      return request<Validation>('/api/datasets/upload/' + action, undefined, content)
    },
    onSuccess: (result) => {
      setReport(result)
      if (result.dataset_id) {
        void queryClient.invalidateQueries({ queryKey: ['dataset-catalog'] })
        void queryClient.invalidateQueries({ queryKey: ['dataset', result.dataset_id] })
        navigate({ pathname: '/', search: selectionSearch(result.dataset_id) })
      }
    },
  })

  function load(selected: File, sheet?: string) {
    setFile(selected)
    setPreview(undefined)
    setReport(undefined)
    validate.reset()
    if (!sheet) setName(selected.name.replace(/\.(csv|xlsx)$/i, '').slice(0, 80))
    inspect.mutate({ selected, sheet })
  }

  const pending = inspect.isPending || validate.isPending
  const ready =
    preview &&
    preview.rows.length > 0 &&
    name.trim() &&
    /^[A-Z]{3}$/.test(currency) &&
    preview.fields.every((field) => !field.required || mapping[field.key])
  function handleValidate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setReport(undefined)
    validate.mutate('validate')
  }

  return (
    <section className="panel upload-panel" id="custom-upload">
      <header className="panel-header">
        <div>
          <h2>Custom Uploaded Dataset</h2>
          <p>
            Import a flat order-line CSV or Excel workbook. The imported data gets its own
            workspace.
          </p>
        </div>
        <span className="panel-mark">
          <FileUp size={17} />
        </span>
      </header>
      <div className="upload-body">
        <label className="file-input form-field">
          Source file
          <input
            type="file"
            accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            disabled={pending}
            onChange={(event) => {
              const selected = event.target.files?.[0]
              if (selected) load(selected)
            }}
          />
        </label>
        <p className="subtle">
          Up to 20 MiB and 100,000 data rows. Use one row per order line, with unique headers.
        </p>
        {inspect.isError && (
          <p role="alert" className="upload-error">
            {inspect.error.message}
          </p>
        )}
        {inspect.isPending && (
          <p role="status" className="subtle">
            Reading source preview…
          </p>
        )}
        {preview && file && (
          <form onSubmit={handleValidate} className="upload-form">
            {preview.sheets.length > 0 && (
              <label className="form-field">
                Worksheet
                <select
                  value={preview.sheet ?? ''}
                  disabled={pending}
                  onChange={(event) => load(file, event.target.value)}
                >
                  {preview.sheets.map((sheet) => (
                    <option key={sheet}>{sheet}</option>
                  ))}
                </select>
              </label>
            )}
            <div className="upload-preview">
              <h3>Source preview</h3>
              {preview.message && <p className="subtle">{preview.message}</p>}
              <div className="table-overflow" tabIndex={0} aria-label="Source preview rows">
                <table>
                  <thead>
                    <tr>
                      {preview.columns.map((column) => (
                        <th scope="col" key={column}>
                          {column}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((row, index) => (
                      <tr key={index}>
                        {row.map((value, cell) => (
                          <td key={cell}>{value || '—'}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <fieldset disabled={pending}>
              <legend>Dataset details</legend>
              <div className="form-grid">
                <label className="form-field">
                  Dataset name
                  <input
                    required
                    maxLength={80}
                    value={name}
                    onChange={(event) => {
                      setName(event.target.value)
                      setReport(undefined)
                    }}
                  />
                </label>
                <label className="form-field">
                  Currency code
                  <input
                    required
                    pattern="[A-Z]{3}"
                    maxLength={3}
                    value={currency}
                    onChange={(event) => {
                      setCurrency(event.target.value.toUpperCase())
                      setReport(undefined)
                    }}
                  />
                </label>
                <label className="form-field">
                  Source type
                  <select
                    value={provenance}
                    onChange={(event) => {
                      setProvenance(event.target.value as Provenance)
                      setReport(undefined)
                    }}
                  >
                    <option value="unverified">Unverified</option>
                    <option value="real">Real transactions</option>
                    <option value="synthetic">Synthetic transactions</option>
                  </select>
                </label>
              </div>
            </fieldset>
            <fieldset disabled={pending}>
              <legend>Schema mapping</legend>
              <p className="subtle">
                Map the required fields. Use ISO dates or native Excel dates and statuses such as
                delivered, shipped, or canceled.
              </p>
              <div className="form-grid mapping-grid">
                {preview.fields.map(({ key, label, required }) => (
                  <label className="form-field" key={key}>
                    <span>
                      {label}
                      {required && <span className="required-mark"> Required</span>}
                    </span>
                    <select
                      aria-label={label}
                      required={required}
                      value={mapping[key] ?? ''}
                      onChange={(event) => {
                        const next = { ...mapping }
                        if (event.target.value) next[key] = event.target.value
                        else delete next[key]
                        setMapping(next)
                        setReport(undefined)
                      }}
                    >
                      <option value="">Select column</option>
                      {preview.columns.map((column) => (
                        <option
                          key={column}
                          value={column}
                          disabled={
                            mapping[key] !== column && Object.values(mapping).includes(column)
                          }
                        >
                          {column}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </fieldset>
            {validate.isError && (
              <p className="upload-error" role="alert">
                {validate.error.message}
              </p>
            )}
            {report && (
              <div
                className={report.valid ? 'upload-result' : 'upload-result invalid'}
                role="status"
              >
                <strong>
                  {report.valid ? 'Validation passed' : count(report.error_count) + ' invalid rows'}
                </strong>
                <p>
                  {count(report.source_rows)} source rows · {count(report.order_count)} orders
                  {report.coverage &&
                    ' · ' +
                      prettyDate(report.coverage.start) +
                      ' – ' +
                      prettyDate(report.coverage.end)}
                </p>
                {!!report.errors.length && (
                  <ul>
                    {report.errors.map(({ row, message }) => (
                      <li key={row}>
                        Row {row} · {message}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            <div className="upload-actions">
              <Button
                variant={report?.valid ? 'outline' : 'default'}
                type="submit"
                disabled={!ready || pending}
              >
                {validate.isPending && validate.variables === 'validate'
                  ? 'Validating…'
                  : 'Validate mapping'}
              </Button>
              {report?.valid && (
                <Button
                  variant="default"
                  disabled={pending}
                  onClick={() => validate.mutate('commit')}
                >
                  <CheckCircle2 size={16} /> {validate.isPending ? 'Importing…' : 'Import dataset'}
                </Button>
              )}
            </div>
          </form>
        )}
      </div>
    </section>
  )
}
