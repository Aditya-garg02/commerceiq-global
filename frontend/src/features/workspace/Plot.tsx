import { LineChart, BarChart, type LineSeriesOption, type BarSeriesOption } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import { init, use as registerComponents } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { Maximize2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/dialog'
import { fixed, money, shortMoney } from '@/lib/format'

registerComponents([
  LineChart,
  BarChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  CanvasRenderer,
])

export type Trace = {
  label: string
  values: (number | null)[]
  type?: 'bar' | 'line'
  dashed?: boolean
}
type PlotProps = {
  title: string
  labels: string[]
  traces: Trace[]
  currency?: string
  unit?: string
  compact?: boolean
  appearance?: 'command'
}

export default function Plot(props: PlotProps) {
  const [expanded, setExpanded] = useState(false)
  if (!props.traces.some(({ values }) => values.some((value) => value != null)))
    return <p className="workspace-note subtle">No measured values in this selection.</p>
  return (
    <>
      <PlotCanvas {...props} expand={() => setExpanded(true)} />
      <Modal
        open={expanded}
        onOpenChange={setExpanded}
        title={props.title}
        description="Use the legend to show or hide each series."
        className={props.appearance ? 'plot-dialog command-plot-dialog' : 'plot-dialog'}
      >
        <PlotCanvas {...props} compact={false} />
      </Modal>
    </>
  )
}

function PlotCanvas({
  title,
  labels,
  traces,
  currency,
  unit = '',
  compact,
  appearance,
  expand,
}: PlotProps & { expand?: () => void }) {
  const element = useRef<HTMLDivElement>(null)
  const [hidden, setHidden] = useState<string[]>([])
  useEffect(() => {
    const host = element.current!
    const chart = init(host)
    const update = () => {
      const styles = getComputedStyle(host)
      const token = (name: string) => styles.getPropertyValue(name).trim()
      const colors = [
        token('--chart-line'),
        token('--chart-comparison'),
        token('--success-text'),
        token('--warning'),
        token('--chart-rose'),
      ]
      const series: (LineSeriesOption | BarSeriesOption)[] = traces.map((trace, index) => ({
        name: trace.label,
        data: trace.values,
        type: trace.type ?? 'line',
        ...(trace.type === 'bar'
          ? {
              barMaxWidth: 26,
              itemStyle: { color: colors[index % colors.length], borderRadius: [4, 4, 0, 0] },
            }
          : {
              itemStyle: { color: colors[index % colors.length] },
              showSymbol: labels.length < 24,
              symbolSize: 5,
              areaStyle:
                index === 0 && !trace.dashed
                  ? {
                      color: {
                        type: 'linear' as const,
                        x: 0,
                        x2: 0,
                        y: 0,
                        y2: 1,
                        colorStops: [
                          { offset: 0, color: token('--chart-fill') },
                          { offset: 1, color: token('--chart-clear') },
                        ],
                      },
                    }
                  : undefined,
              lineStyle: {
                type: trace.dashed ? ('dashed' as const) : ('solid' as const),
                width: 2.2,
                color: colors[index % colors.length],
                ...(appearance === 'command' && {
                  shadowBlur: 5,
                  shadowColor: colors[index % colors.length],
                }),
              },
            }),
      }))
      chart.setOption(
        {
          animation: !matchMedia('(prefers-reduced-motion: reduce)').matches,
          animationDuration: 260,
          legend: {
            show: false,
            selected: Object.fromEntries(
              traces.map(({ label }) => [label, !hidden.includes(label)]),
            ),
          },
          tooltip: {
            trigger: 'axis',
            confine: true,
            renderMode: 'richText',
            backgroundColor: token('--elevated'),
            borderColor: token('--border-strong'),
            textStyle: { color: token('--text') },
            valueFormatter: (value: unknown) =>
              typeof value === 'number'
                ? currency
                  ? money(value, currency)
                  : fixed(value) + unit
                : '—',
          },
          grid: {
            left: 5,
            right: 18,
            top: 12,
            bottom: 4,
            outerBoundsMode: 'same',
            outerBoundsContain: 'axisLabel',
          },
          xAxis: {
            type: 'category',
            data: labels,
            boundaryGap: traces.some(({ type }) => type === 'bar'),
            axisLine: { lineStyle: { color: token('--border-strong') } },
            axisTick: { show: false },
            axisLabel: { color: token('--muted'), hideOverlap: true },
          },
          yAxis: {
            type: 'value',
            splitNumber: compact ? 3 : 5,
            axisLabel: {
              color: token('--muted'),
              fontSize: compact ? 10 : 11,
              formatter: (value: number) =>
                currency ? shortMoney(value, currency) : fixed(value) + unit,
            },
            splitLine: { lineStyle: { color: token('--border'), type: 'dashed' } },
          },
          series,
        },
        { notMerge: true },
      )
    }
    update()
    const size = new ResizeObserver(() => {
      if (host.isConnected && host.clientWidth && host.clientHeight) chart.resize()
    })
    const theme = new MutationObserver(update)
    size.observe(host)
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => {
      size.disconnect()
      theme.disconnect()
      chart.dispose()
    }
  }, [labels, traces, currency, unit, hidden, compact, appearance])

  return (
    <div className={compact ? 'workspace-plot compact-plot' : 'workspace-plot'}>
      <div className="plot-toolbar">
        <ul className="plot-legend">
          {traces.map((trace, index) => (
            <li key={trace.label}>
              <button
                type="button"
                title={'Toggle ' + trace.label}
                aria-pressed={!hidden.includes(trace.label)}
                onClick={() =>
                  setHidden((previous) =>
                    previous.includes(trace.label)
                      ? previous.filter((label) => label !== trace.label)
                      : [...previous, trace.label],
                  )
                }
              >
                <i className={'plot-key plot-key-' + index} />
                {trace.label}
              </button>
            </li>
          ))}
        </ul>
        {expand && (
          <Button variant="ghost" size="icon" aria-label={'Expand ' + title} onClick={expand}>
            <Maximize2 size={14} />
          </Button>
        )}
      </div>
      <div ref={element} className="workspace-canvas" role="img" aria-label={title} />
    </div>
  )
}
