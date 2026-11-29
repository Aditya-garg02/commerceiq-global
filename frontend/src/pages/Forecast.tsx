import { useQuery } from '@tanstack/react-query'
import { lazy, Suspense, useState } from 'react'
import { PageState } from '@/components/PageState'
import { Button } from '@/components/ui/button'
import { LoadState, useWorkspace, WorkspaceHeading } from '@/features/workspace/selection'
import { cash, day, numeric, percent, WorkspaceTable } from '@/features/workspace/table'
import { filterQueryString, request, type Period } from '@/lib/api'
import { count, money, prettyDate } from '@/lib/format'
import { grains, type Grain } from './Sales'

const Plot = lazy(() => import('@/features/workspace/Plot'))
export const models = [
  ['naive', 'Naïve'],
  ['seasonal_naive', 'Seasonal naïve'],
  ['moving_average', 'Moving average'],
  ['exponential', 'Exponential smoothing'],
  ['holt_winters', 'Holt–Winters'],
  ['arima', 'ARIMA (1,1,0)'],
  ['sarima', 'Seasonal ARIMA'],
] as const
export type Model = (typeof models)[number][0]
type Score = {
  mae: number
  rmse: number
  mape: number | null
  observations: number
  mape_observations: number
}
type ModelResult = {
  model: string
  label: string
  definition: string
  reason: string | null
  accuracy: Score | null
}
type Forecast = {
  history: { date: string; sales: number }[]
  predictions: { date: string; sales: number; lower: number | null; upper: number | null }[]
  residuals: { date: string; actual: number; estimate: number; residual: number }[]
  seasonal: { position: number; average: number; observations: number }[]
  selected: ModelResult
  models: ModelResult[]
  comparison: { difference: number; better: boolean; baseline: string } | null
  observations: number
  training_start: string | null
  training_end: string | null
  period: Period
  currency: string
  interval: number | null
}
const initial = { model: 'naive' as Model, grain: 'month' as Grain, horizon: 3 }

export default function ForecastPage() {
  const { dataset, filters, update } = useWorkspace()
  const source = dataset.data
  const [draft, setDraft] = useState(initial)
  const [applied, setApplied] = useState(initial)
  const params = filterQueryString(filters)
  params.set('model', applied.model)
  params.set('grain', applied.grain)
  params.set('horizon', String(applied.horizon))
  const forecast = useQuery({
    queryKey: ['forecast-workspace', params.toString()],
    queryFn: ({ signal }) => request<Forecast>('/api/forecast?' + params, signal),
    enabled: !!source?.ready,
    staleTime: 30_000,
  })
  const data = forecast.data
  const history = data?.history.slice(-80) ?? []
  const predictions = data?.predictions ?? []
  const labels = [...history, ...predictions].map((point) => prettyDate(point.date))
  const observed = [...history.map((point) => point.sales), ...predictions.map(() => null)]
  const estimated = [
    ...history.map((point, index) =>
      index === history.length - 1 && predictions.length ? point.sales : null,
    ),
    ...predictions.map((point) => point.sales),
  ]
  const metric = cash(data?.currency ?? source?.currency ?? 'BRL')
  return (
    <div className="page">
      <WorkspaceHeading
        title="Sales forecasting"
        description="Train on the selected dates and compare models on later, observed periods."
        dataset={source}
        filters={filters}
        update={update}
      />
      {source?.ready && (
        <form
          className="workspace-controls"
          onSubmit={(event) => {
            event.preventDefault()
            setApplied(draft)
          }}
        >
          <label className="form-field">
            Forecast model
            <select
              value={draft.model}
              onChange={(event) => setDraft({ ...draft, model: event.target.value as Model })}
            >
              {models.map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="form-field">
            Time aggregation
            <select
              value={draft.grain}
              onChange={(event) => setDraft({ ...draft, grain: event.target.value as Grain })}
            >
              {grains.map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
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
              value={draft.horizon || ''}
              onChange={(event) => setDraft({ ...draft, horizon: Number(event.target.value) })}
            />
          </label>
          <Button type="submit" variant="default" disabled={forecast.isFetching}>
            Run forecast
          </Button>
        </form>
      )}
      <LoadState query={dataset} title="Dataset unavailable">
        {!source?.ready ? (
          <PageState title="This dataset is awaiting records" />
        ) : (
          <LoadState query={forecast} title="Forecast unavailable">
            {data && (
              <div className="workspace-results">
                <section className="panel">
                  <header className="panel-header">
                    <div>
                      <h2>{data.selected.label} forecast</h2>
                      <p>{data.selected.definition}</p>
                    </div>
                  </header>
                  <p className="workspace-note subtle">
                    {data.training_start && data.training_end
                      ? count(data.observations) +
                        ' complete training periods · ' +
                        prettyDate(data.training_start) +
                        ' – ' +
                        prettyDate(data.training_end)
                      : 'No complete training periods found.'}
                  </p>
                  {data.selected.reason && (
                    <p className="workspace-note" role="status">
                      {data.selected.reason}
                    </p>
                  )}
                  {history.length > 0 && (
                    <Suspense
                      fallback={
                        <p className="workspace-note" role="status">
                          Loading chart…
                        </p>
                      }
                    >
                      <Plot
                        title="Observed sales and future estimates"
                        labels={labels}
                        currency={data.currency}
                        traces={[
                          { label: 'Source sales', values: observed },
                          ...(predictions.length
                            ? [{ label: 'Forecast estimates', values: estimated, dashed: true }]
                            : []),
                          ...(data.interval
                            ? [
                                {
                                  label: data.interval + '% lower bound',
                                  values: [
                                    ...history.map(() => null),
                                    ...predictions.map((point) => point.lower),
                                  ],
                                  dashed: true,
                                },
                                {
                                  label: data.interval + '% upper bound',
                                  values: [
                                    ...history.map(() => null),
                                    ...predictions.map((point) => point.upper),
                                  ],
                                  dashed: true,
                                },
                              ]
                            : []),
                        ]}
                      />
                    </Suspense>
                  )}
                </section>
                <WorkspaceTable
                  title="Forecast estimates"
                  rows={predictions}
                  dataset={source}
                  period={data.period}
                  note={
                    data.interval
                      ? data.interval + '% model-based prediction intervals. Values are estimates.'
                      : 'Values are estimates from the selected model.'
                  }
                  columns={[
                    { key: 'date', label: 'Period start', format: day },
                    { key: 'sales', label: 'Estimate', format: metric },
                    { key: 'lower', label: 'Lower bound', format: metric },
                    { key: 'upper', label: 'Upper bound', format: metric },
                  ]}
                />
                <WorkspaceTable
                  title="Walk-forward model comparison"
                  note={
                    data.comparison
                      ? (data.comparison.difference === 0
                          ? 'The selected model matched the naïve MAE.'
                          : 'The selected model had ' +
                            money(Math.abs(data.comparison.difference), data.currency) +
                            (data.comparison.better ? ' lower' : ' higher') +
                            ' MAE than the naïve baseline.') +
                        ' Models predict the same held-out periods. MAPE skips zero actuals.'
                      : 'Models predict the same held-out periods. MAPE skips zero actuals. Choose an advanced model to benchmark it.'
                  }
                  rows={data.models.map((model) => ({
                    label: model.label,
                    mae: model.accuracy?.mae ?? null,
                    rmse: model.accuracy?.rmse ?? null,
                    mape: model.accuracy?.mape ?? null,
                    count: model.accuracy?.observations ?? null,
                    mape_count: model.accuracy?.mape_observations ?? null,
                    status:
                      model.reason ?? (model.accuracy ? 'Evaluated' : 'Select model to evaluate'),
                  }))}
                  columns={[
                    { key: 'label', label: 'Model' },
                    { key: 'mae', label: 'MAE', format: metric },
                    { key: 'rmse', label: 'RMSE', format: metric },
                    { key: 'mape', label: 'MAPE', format: percent },
                    { key: 'count', label: 'Periods', format: numeric },
                    { key: 'mape_count', label: 'MAPE periods', format: numeric },
                    { key: 'status', label: 'Validation status' },
                  ]}
                />
                <WorkspaceTable
                  title="Residual analysis"
                  rows={data.residuals}
                  dataset={source}
                  period={data.period}
                  note="Residual equals the observed value minus its one-step estimate from the preceding training periods."
                  columns={[
                    { key: 'date', label: 'Validation period', format: day },
                    { key: 'actual', label: 'Observed', format: metric },
                    { key: 'estimate', label: 'Estimate', format: metric },
                    { key: 'residual', label: 'Residual', format: metric },
                  ]}
                />
                {data.seasonal.length > 0 && (
                  <WorkspaceTable
                    title="Observed seasonality"
                    rows={data.seasonal}
                    note="Average sales by position in the seasonal cycle, starting with the first training bucket."
                    columns={[
                      { key: 'position', label: 'Cycle position', format: numeric },
                      { key: 'average', label: 'Mean sales', format: metric },
                      { key: 'observations', label: 'Periods', format: numeric },
                    ]}
                  />
                )}
              </div>
            )}
          </LoadState>
        )}
      </LoadState>
    </div>
  )
}
