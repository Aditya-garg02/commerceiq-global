import { useState } from 'react'
import { fixed } from '@/lib/format'

export type Slice = { key: string; label: string; value: number; tone?: number }

export function Composition({
  title,
  hint,
  slices,
  format,
  onSelect,
}: {
  title: string
  hint: string
  slices: Slice[]
  format: (value: number) => string
  onSelect?: (key: string) => void
}) {
  const [highlight, setHighlight] = useState<string>()
  const visible = slices.filter(({ value }) => value > 0 && Number.isFinite(value))
  const total = visible.reduce((sum, { value }) => sum + value, 0)
  const active = visible.find(({ key }) => key === highlight)
  let offset = 0
  const segments = visible.map((item, index) => {
    const size = (item.value * 100) / total
    const segment = {
      ...item,
      start: offset,
      size,
      color: 'var(--series-' + (((item.tone ?? index) % 8) + 1) + ')',
    }
    offset += size
    return segment
  })
  return (
    <section className="panel composition-panel">
      <header className="panel-header">
        <div>
          <h2>{title}</h2>
          <p>{hint}</p>
        </div>
      </header>
      {segments.length ? (
        <div className="composition-content">
          <div className="composition-ring">
            <svg viewBox="0 0 120 120" role="img" aria-label={title}>
              <circle cx="60" cy="60" r="51" stroke="var(--border)" strokeWidth="12" fill="none" />
              {segments.map(({ key, label, value, size, start, color }) => (
                <circle
                  key={key}
                  cx="60"
                  cy="60"
                  r="51"
                  pathLength="100"
                  stroke={color}
                  strokeWidth={active?.key === key ? 15 : 12}
                  fill="none"
                  strokeDasharray={Math.max(0, size - Math.min(1, size * 0.14)) + ' 100'}
                  strokeDashoffset={-start}
                  transform="rotate(-90 60 60)"
                  onMouseEnter={() => setHighlight(key)}
                  onMouseLeave={() => setHighlight(undefined)}
                  onClick={onSelect ? () => onSelect(key) : undefined}
                >
                  <title>
                    {label} · {format(value)} · {fixed(size)}%
                  </title>
                </circle>
              ))}
            </svg>
            <div className="composition-total" aria-hidden="true">
              <strong>{format(active?.value ?? total)}</strong>
              <small>{active?.label ?? 'Total shown'}</small>
            </div>
          </div>
          <ul className="composition-legend">
            {segments.map(({ key, label, color, size, value }) => (
              <li key={key}>
                <button
                  type="button"
                  title={format(value)}
                  aria-label={label + ' · ' + fixed(size) + '%'}
                  aria-pressed={active?.key === key}
                  onMouseEnter={() => setHighlight(key)}
                  onMouseLeave={() => setHighlight(undefined)}
                  onFocus={() => setHighlight(key)}
                  onBlur={() => setHighlight(undefined)}
                  onClick={() => {
                    setHighlight(key)
                    onSelect?.(key)
                  }}
                >
                  <i style={{ backgroundColor: color }} />
                  <span>{label}</span>
                  <strong>{fixed(size)}%</strong>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="workspace-note subtle">No positive values in this selection.</p>
      )}
    </section>
  )
}
