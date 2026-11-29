import { ScatterChart } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import { init, use as registerComponents } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { useEffect, useRef } from 'react'
import { shortMoney } from '@/lib/format'
import { segmentTone } from './segmentPalette'

registerComponents([ScatterChart, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer])

type Point = { recency: number; frequency: number; monetary: number; segment: string }

export default function CustomerScatter({
  points,
  currency,
}: {
  points: Point[]
  currency: string
}) {
  const element = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const host = element.current!
    const grouped = new Map<string, number[][]>()
    for (const point of points) {
      const values = grouped.get(point.segment) ?? []
      values.push([point.recency, point.monetary, point.frequency])
      grouped.set(point.segment, values)
    }
    const chart = init(host)
    const render = () => {
      const css = getComputedStyle(host)
      const muted = css.getPropertyValue('--muted').trim()
      chart.setOption({
        animation: !matchMedia('(prefers-reduced-motion: reduce)').matches,
        animationDuration: 220,
        grid: { top: 14, bottom: 85, right: 18, left: 76 },
        legend: { type: 'scroll', bottom: 4, textStyle: { color: muted } },
        tooltip: {
          confine: true,
          renderMode: 'richText',
          backgroundColor: css.getPropertyValue('--elevated').trim(),
          borderColor: css.getPropertyValue('--border-strong').trim(),
          textStyle: { color: css.getPropertyValue('--text').trim() },
        },
        xAxis: {
          name: 'Days since last order',
          nameLocation: 'middle',
          nameGap: 30,
          type: 'value',
          axisLabel: { color: muted },
        },
        yAxis: {
          name: 'Observed value',
          nameLocation: 'middle',
          nameGap: 58,
          type: 'value',
          axisLabel: { color: muted, formatter: (value: number) => shortMoney(value, currency) },
        },
        series: Array.from(grouped, ([name, data]) => ({
          name,
          type: 'scatter' as const,
          dimensions: ['Days since last order', `Observed value (${currency})`, 'Orders'],
          encode: { x: 0, y: 1, tooltip: [0, 1, 2] },
          data,
          symbolSize: (value: number[]) => Math.min(14, 5 + value[2]),
          itemStyle: {
            opacity: 0.72,
            color: css.getPropertyValue('--series-' + (segmentTone(name) + 1)).trim(),
          },
        })),
      })
    }
    render()
    const resize = new ResizeObserver(() => {
      if (host.isConnected && host.clientWidth && host.clientHeight) chart.resize()
    })
    const theme = new MutationObserver(render)
    resize.observe(host)
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => {
      resize.disconnect()
      theme.disconnect()
      chart.dispose()
    }
  }, [points, currency])

  return (
    <div
      ref={element}
      className="workspace-canvas"
      role="img"
      aria-label="Customer recency and observed value by segment"
    />
  )
}
