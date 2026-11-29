import { ScatterChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import { init, use as registerComponents } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { useEffect, useRef } from 'react'
import { fixed, money, words } from '@/lib/format'
import type { Row } from './table'

registerComponents([ScatterChart, GridComponent, TooltipComponent, CanvasRenderer])

export default function ProfitScatter({
  categories,
  currency,
}: {
  categories: Row[]
  currency: string
}) {
  const element = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const host = element.current!
    const chart = init(host)
    const data = categories.flatMap((category) => {
      if (
        typeof category.sales !== 'number' ||
        typeof category.discounts !== 'number' ||
        typeof category.gross_margin !== 'number'
      )
        return []
      const subtotal = category.sales + category.discounts
      return subtotal > 0
        ? [
            {
              name: words(String(category.category)),
              value: [(100 * category.discounts) / subtotal, category.gross_margin, category.sales],
            },
          ]
        : []
    })
    const maxSales = Math.max(1, ...data.map(({ value }) => value[2]))
    const draw = () => {
      const style = getComputedStyle(host)
      const token = (name: string) => style.getPropertyValue(name).trim()
      const axisStyle = {
        type: 'value' as const,
        nameLocation: 'middle' as const,
        nameTextStyle: { color: token('--muted') },
        axisLabel: { color: token('--muted'), formatter: '{value}%' },
        splitLine: { lineStyle: { color: token('--border') } },
      }
      chart.setOption({
        animation: !matchMedia('(prefers-reduced-motion: reduce)').matches,
        animationDuration: 220,
        grid: { left: 56, right: 21, top: 17, bottom: 50 },
        tooltip: {
          trigger: 'item',
          renderMode: 'richText',
          confine: true,
          backgroundColor: token('--elevated'),
          borderColor: token('--border-strong'),
          textStyle: { color: token('--text') },
          formatter: (arg: unknown) => {
            const { name, value } = arg as { name: string; value: number[] }
            return (
              name +
              '\nDiscount rate: ' +
              fixed(value[0]) +
              '%\nGross margin: ' +
              fixed(value[1]) +
              '%\nSales: ' +
              money(value[2], currency)
            )
          },
        },
        xAxis: { ...axisStyle, name: 'Discount share of gross sales', nameGap: 31 },
        yAxis: { ...axisStyle, name: 'Merchandise margin', nameGap: 43, scale: true },
        series: [
          {
            type: 'scatter',
            data,
            symbolSize: (point: number[]) => 7 + 15 * Math.sqrt(Math.max(0, point[2]) / maxSales),
            itemStyle: {
              color: token('--series-2'),
              borderColor: token('--series-1'),
              borderWidth: 1,
              opacity: 0.82,
            },
          },
        ],
      })
    }
    draw()
    const resize = new ResizeObserver(() => {
      if (host.isConnected && host.clientWidth && host.clientHeight) chart.resize()
    })
    const theme = new MutationObserver(draw)
    resize.observe(host)
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => {
      resize.disconnect()
      theme.disconnect()
      chart.dispose()
    }
  }, [categories, currency])
  return (
    <div
      ref={element}
      className="workspace-canvas profit-canvas"
      role="img"
      aria-label="Category discount share and gross margin"
    />
  )
}
