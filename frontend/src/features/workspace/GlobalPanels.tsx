import { Activity, Maximize2, type LucideIcon } from 'lucide-react'
import { lazy, Suspense, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/dialog'
import { ProvenanceBadge } from '@/features/datasets/Source'
import { Sparkline } from '@/features/dashboard/OverviewPanels'
import type { DatasetInfo } from '@/lib/api'
import type { MapValue } from './WorldMap'

const WorldMap = lazy(() => import('./WorldMap'))

export function GlobalHeading({
  title,
  description,
  dataset,
  controls,
}: {
  title: string
  description?: string
  dataset?: DatasetInfo
  controls?: ReactNode
}) {
  return (
    <section className="page-heading global-heading">
      <div>
        {dataset && (
          <div className="page-context">
            <ProvenanceBadge dataset={dataset} />
            <strong>{dataset.name}</strong>
          </div>
        )}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {controls}
    </section>
  )
}

export function MetricStrip({
  metrics,
}: {
  metrics: {
    label: string
    value: ReactNode
    note?: string
    trend?: ReactNode
    values?: (number | null)[]
    icon?: LucideIcon
    definition?: string
    direction?: 'up' | 'down'
  }[]
}) {
  return (
    <dl className="global-metrics">
      {metrics.map(
        ({ label, value, note, trend, values, icon: Icon = Activity, definition, direction }) => (
          <div className="panel global-metric" key={label} title={definition ?? note}>
            <dt>
              <span className="global-metric-icon">
                <Icon aria-hidden="true" size={14} />
              </span>
              {label}
            </dt>
            <dd data-direction={direction}>
              <span className="metric-readout" key={typeof value === 'string' ? value : label}>
                {value}
              </span>
              {note && <span className="subtle global-metric-note">{note}</span>}
              {trend ?? (values && <Sparkline values={values} />)}
            </dd>
          </div>
        ),
      )}
    </dl>
  )
}

export function WorldPanel({
  title,
  hint,
  values,
  format,
  onSelect,
  scale,
  selected,
  digital = false,
  outlook,
}: {
  title: string
  hint: string
  values: MapValue[]
  format: (n: number) => string
  onSelect: (code: string) => void
  scale?: 'log' | 'linear'
  selected?: string
  digital?: boolean
  outlook?: ReactNode
}) {
  const [expanded, setExpanded] = useState(false)
  const renderMap = (inspection = false) => (
    <Suspense
      fallback={
        <div className="world-map-canvas skeleton" role="status" aria-label="Loading map" />
      }
    >
      <WorldMap
        title={title}
        values={values}
        format={format}
        onSelect={onSelect}
        scale={scale}
        selected={selected}
        digital={digital}
        inspection={inspection}
      />
    </Suspense>
  )
  return (
    <section className="panel world-panel">
      <header className="panel-header">
        <div>
          <h2>{title}</h2>
          <p>{hint}</p>
        </div>
        <Button
          size="icon"
          variant="ghost"
          aria-label="Expand world map"
          title="Expand world map"
          onClick={() => setExpanded(true)}
        >
          <Maximize2 size={16} />
        </Button>
      </header>
      {digital ? (
        <div className="command-map-layout">
          {renderMap()}
          {outlook}
        </div>
      ) : (
        renderMap()
      )}
      <Modal
        open={expanded}
        onOpenChange={setExpanded}
        title={title}
        description={hint}
        className={digital ? 'world-map-dialog command-map-dialog' : 'world-map-dialog'}
      >
        {renderMap(true)}
      </Modal>
    </section>
  )
}
