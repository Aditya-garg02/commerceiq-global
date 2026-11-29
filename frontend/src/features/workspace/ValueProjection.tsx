import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { LoadState } from '@/features/workspace/selection'
import { cash, numeric, WorkspaceTable, type Row } from '@/features/workspace/table'
import { filterQueryString, request, type DatasetInfo, type Filters, type Period } from '@/lib/api'
import { count, money, prettyDate } from '@/lib/format'

type Projection = {
  period: Period
  training_as_of: string
  validation_as_of: string
  estimate_through: string
  validation_buyers?: number
  validation_spenders?: number
  model_rmse?: number | null
  baseline_rmse?: number | null
  reason: string | null
  rows: Row[]
}
const bands = ['0–30 days', '31–60 days', '61–90 days', '91–179 days']

export function ValueProjection({ dataset, filters }: { dataset: DatasetInfo; filters: Filters }) {
  const [enabled, setEnabled] = useState(false)
  const params = filterQueryString(filters).toString()
  const query = useQuery({
    queryKey: ['customer-value-projection', params],
    queryFn: ({ signal }) => request<Projection>('/api/customer/projection?' + params, signal),
    enabled,
    staleTime: 60_000,
  })
  const data = query.data
  return (
    <>
      <section className="panel">
        <header className="panel-header">
          <div>
            <h2>90-day spending estimate</h2>
            <p>Compare a buyer-group estimate with the overall mean on a later 90-day window.</p>
          </div>
          {!enabled && (
            <Button size="small" onClick={() => setEnabled(true)}>
              Validate estimate
            </Button>
          )}
        </header>
        {!enabled && (
          <p className="workspace-note subtle">
            Use at least 360 days to validate against observed purchases. Estimates apply to
            eligible buyer groups and cover spending on orders delivered within 90 days.
          </p>
        )}
        {enabled && (
          <LoadState query={query} title="Value projection unavailable">
            {data && (
              <div className="workspace-note projection-result" role="status">
                {data.reason && <p>{data.reason}</p>}
                {data.validation_buyers != null && (
                  <p>
                    {count(data.validation_buyers)} validation buyers ·{' '}
                    {count(data.validation_spenders ?? 0)} with positive observed follow-up spend
                  </p>
                )}
                {data.model_rmse != null && data.baseline_rmse != null && (
                  <p>
                    Validation RMSE {money(data.model_rmse, dataset.currency)} · Overall mean{' '}
                    {money(data.baseline_rmse, dataset.currency)}
                  </p>
                )}
                {data.rows.length > 0 && (
                  <p>
                    Training cutoff {prettyDate(data.training_as_of)} · Validation cutoff{' '}
                    {prettyDate(data.validation_as_of)} · Estimate through{' '}
                    {prettyDate(data.estimate_through)}
                  </p>
                )}
              </div>
            )}
          </LoadState>
        )}
      </section>
      {!!data?.rows.length && (
        <WorkspaceTable
          title="Estimated future spending by buyer group"
          note="Group estimates use up to 180 days of delivered-order history. The holdout RMSE shows observed forecast error per buyer."
          rows={data.rows.map((row) => ({
            ...row,
            group: row.frequency === 1 ? 'One order' : 'Two or more',
            band: bands[Number(row.recency)],
          }))}
          dataset={dataset}
          period={data.period}
          columns={[
            { key: 'group', label: 'Prior orders' },
            { key: 'band', label: 'Days since last order' },
            { key: 'buyers', label: 'Eligible buyers', format: numeric },
            {
              key: 'estimate',
              label: 'Estimated 90-day spend per buyer',
              format: cash(dataset.currency),
            },
          ]}
        />
      )}
    </>
  )
}
