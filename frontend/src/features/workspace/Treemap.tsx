import { TreemapChart } from 'echarts/charts'
import { TooltipComponent } from 'echarts/components'
import { init, use as registerComponents } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { useEffect, useRef } from 'react'
import { money, shortMoney } from '@/lib/format'
import type { Slice } from './Composition'

registerComponents([TreemapChart, TooltipComponent, CanvasRenderer])

export default function Treemap({
  title,
  items,
  currency,
  onSelect,
}: {
  title: string
  items: Slice[]
  currency: string
  onSelect?: (key: string) => void
}) {
  const element = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const host = element.current!
    const chart = init(host)
    const draw = () => {
      const styles = getComputedStyle(host)
      const token = (name: string) => styles.getPropertyValue(name).trim()
      chart.setOption({
        animation: !matchMedia('(prefers-reduced-motion: reduce)').matches,
        animationDuration: 230,
        tooltip: {
          confine: true,
          trigger: 'item',
          renderMode: 'richText',
          backgroundColor: token('--elevated'),
          borderColor: token('--border-strong'),
          textStyle: { color: token('--text') },
          formatter: (arg: unknown) => {
            const { name, value } = arg as { name: string; value: number }
            return name + '\n' + money(value, currency)
          },
        },
        series: [
          {
            type: 'treemap',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            roam: false,
            nodeClick: false,
            breadcrumb: { show: false },
            itemStyle: {
              borderColor: token('--surface'),
              borderWidth: 3,
              gapWidth: 3,
              borderRadius: 7,
            },
            label: {
              color: '#ffffff',
              overflow: 'truncate',
              fontSize: 11,
              formatter: (arg: unknown) => {
                const { name, value } = arg as { name: string; value: number }
                return name + '\n' + shortMoney(value, currency)
              },
            },
            data: items
              .filter(({ value }) => value > 0)
              .map(({ key, label, value }, index) => ({
                id: key,
                name: label,
                value,
                itemStyle: {
                  color: ['#57379b', '#164b91', '#3452a4', '#793d94', '#155968'][index % 5],
                },
              })),
          },
        ],
      })
    }
    draw()
    if (onSelect)
      chart.on('click', ({ data }) => {
        const key = (data as { id?: string } | undefined)?.id
        if (key) onSelect(key)
      })
    const observer = new ResizeObserver(() => {
      if (host.isConnected && host.clientWidth && host.clientHeight) chart.resize()
    })
    const theme = new MutationObserver(draw)
    observer.observe(host)
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => {
      observer.disconnect()
      theme.disconnect()
      chart.dispose()
    }
  }, [items, currency, onSelect])
  return (
    <div className="workspace-canvas treemap-canvas" ref={element} role="img" aria-label={title} />
  )
}
