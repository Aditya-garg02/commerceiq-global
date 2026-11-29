import { LineChart, type LineSeriesOption } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import { init, use as registerComponents } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { useReducedMotion } from 'motion/react'
import { useEffect, useRef } from 'react'
import type { Dashboard, TrendKey } from '@/lib/api'
import { shortMoney, shortCount } from '@/lib/format'
import { bucketPeriods, describePeriod } from './buckets'
import { metricDetails } from './metrics'

registerComponents([LineChart, GridComponent, TooltipComponent, CanvasRenderer])

export default function TrendChart({
  data,
  metric,
  compare,
}: {
  data: Dashboard
  metric: TrendKey
  compare: boolean
}) {
  const element = useRef<HTMLDivElement>(null)
  const motionReduced = useReducedMotion()
  useEffect(() => {
    const host = element.current!
    const chart = init(host)
    const label = metricDetails[metric].label
    const currentValues = data.trend.map((point) => point[metric])
    const priorValues = compare ? data.comparison_trend?.map((point) => point[metric]) : undefined
    const windows = data.trend.map((point) => bucketPeriods(data, point.date))
    const apply = () => {
      const style = getComputedStyle(host)
      const color = (name: string) => style.getPropertyValue(name).trim()
      const axis = new Intl.DateTimeFormat(
        'en-US',
        data.bucket === 'month'
          ? { month: 'short', year: '2-digit', timeZone: 'UTC' }
          : { month: 'short', day: 'numeric', timeZone: 'UTC' },
      )
      const series: LineSeriesOption[] = [
        {
          type: 'line',
          name: label,
          data: currentValues,
          showSymbol: currentValues.length < 3 || currentValues.includes(null),
          symbolSize: 6,
          lineStyle: { color: color('--chart-line'), width: 2.5 },
          itemStyle: { color: color('--chart-line') },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              x2: 0,
              y: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: color('--chart-fill') },
                { offset: 1, color: color('--chart-clear') },
              ],
            },
          },
        },
      ]
      if (priorValues)
        series.push({
          type: 'line',
          name: 'Prior period',
          data: priorValues,
          showSymbol: priorValues.length < 3 || priorValues.includes(null),
          symbolSize: 5,
          lineStyle: { color: color('--chart-comparison'), width: 2, type: 'dashed' },
          itemStyle: { color: color('--chart-comparison') },
        })

      const valueLabel = (value: number | null) =>
        value == null ? 'Unavailable' : metricDetails[metric].format(value, data.currency)
      chart.setOption(
        {
          animation: !motionReduced,
          animationDuration: 400,
          grid: {
            left: 4,
            right: 16,
            top: 12,
            bottom: 4,
            outerBoundsMode: 'same',
            outerBoundsContain: 'axisLabel',
          },
          tooltip: {
            trigger: 'axis',
            confine: true,
            backgroundColor: color('--elevated'),
            borderColor: color('--border'),
            textStyle: { color: color('--text'), fontFamily: 'Inter Variable', fontSize: 13 },
            axisPointer: { lineStyle: { color: color('--border-strong') } },
            formatter: (items: unknown) => {
              const index = Array.isArray(items) ? items[0]?.dataIndex : undefined
              const window = typeof index === 'number' ? windows[index] : undefined
              if (!window) return ''
              const selected =
                describePeriod(window.current) + ' · ' + valueLabel(currentValues[index])
              return priorValues && window.previous
                ? selected +
                    '<br>' +
                    describePeriod(window.previous) +
                    ' · ' +
                    valueLabel(priorValues[index])
                : selected
            },
          },
          xAxis: {
            type: 'category',
            boundaryGap: false,
            data: data.trend.map((point) => point.date),
            axisLine: { lineStyle: { color: color('--border') } },
            axisTick: { show: false },
            axisLabel: {
              color: color('--muted'),
              margin: 13,
              hideOverlap: true,
              fontSize: 12,
              formatter: (date: string) => axis.format(new Date(date)),
            },
          },
          yAxis: {
            type: 'value',
            min: 0,
            splitNumber: 4,
            max: metric === 'review_score' ? 5 : undefined,
            axisLabel: {
              color: color('--muted'),
              fontSize: 12,
              formatter: (value: number) => {
                if (metric === 'sales' || metric === 'aov') return shortMoney(value, data.currency)
                if (metric.endsWith('_rate')) return shortCount(value) + '%'
                if (metric === 'delivery_days') return shortCount(value) + ' d'
                return shortCount(value)
              },
            },
            splitLine: { lineStyle: { color: color('--border'), type: 'dashed' } },
          },
          series,
        },
        { notMerge: true },
      )
    }
    apply()
    const observer = new ResizeObserver(() => chart.resize())
    observer.observe(host)
    const theme = new MutationObserver(apply)
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => {
      observer.disconnect()
      theme.disconnect()
      chart.dispose()
    }
  }, [data, metric, compare, motionReduced])
  return (
    <div
      className="trend-canvas"
      ref={element}
      role="img"
      aria-label={metricDetails[metric].label + ' over time'}
      aria-description={
        compare
          ? 'Includes the aligned prior period. Open the chart data table for dates and values.'
          : undefined
      }
    />
  )
}
