import { MapChart } from 'echarts/charts'
import { GeoComponent, TooltipComponent, VisualMapComponent } from 'echarts/components'
import { init, registerMap, use as registerComponents } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { useEffect, useRef, useState } from 'react'
import { money, shortMoney } from '@/lib/format'

registerComponents([MapChart, GeoComponent, TooltipComponent, VisualMapComponent, CanvasRenderer])

const CODES: Record<string, string> = {
  '11': 'RO',
  '12': 'AC',
  '13': 'AM',
  '14': 'RR',
  '15': 'PA',
  '16': 'AP',
  '17': 'TO',
  '21': 'MA',
  '22': 'PI',
  '23': 'CE',
  '24': 'RN',
  '25': 'PB',
  '26': 'PE',
  '27': 'AL',
  '28': 'SE',
  '29': 'BA',
  '31': 'MG',
  '32': 'ES',
  '33': 'RJ',
  '35': 'SP',
  '41': 'PR',
  '42': 'SC',
  '43': 'RS',
  '50': 'MS',
  '51': 'MT',
  '52': 'GO',
  '53': 'DF',
}
let geometry: Promise<Parameters<typeof registerMap>[1]> | undefined
function boundaries() {
  geometry ??= fetch('/brazil-states.geojson')
    .then(async (response) => {
      if (!response.ok) throw new Error('The state boundary file could not be loaded.')
      const map = (await response.json()) as {
        features: { properties: { codarea: string; name?: string } }[]
      }
      for (const feature of map.features)
        feature.properties.name = CODES[String(feature.properties.codarea)]
      return map as unknown as Parameters<typeof registerMap>[1]
    })
    .catch((error) => {
      geometry = undefined
      throw error
    })
  return geometry
}

export default function BrazilMap({
  values,
  currency,
  onState,
  compact = false,
}: {
  values: { name: string; value: number }[]
  currency: string
  onState: (name: string) => void
  compact?: boolean
}) {
  const host = useRef<HTMLDivElement>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let running = true
    let cleanup: (() => void) | undefined
    boundaries()
      .then((map) => {
        if (!running || !host.current) return
        const target = host.current
        registerMap('commerceiq-brazil-states', map)
        const chart = init(target, null, {
          width: Math.max(1, target.clientWidth),
          height: Math.max(1, target.clientHeight),
        })
        const update = () => {
          const style = getComputedStyle(target)
          chart.setOption({
            tooltip: {
              trigger: 'item',
              confine: true,
              renderMode: 'richText',
              valueFormatter: (value: unknown) =>
                typeof value === 'number' ? money(value, currency) : 'No matching sales',
            },
            visualMap: {
              min: 0,
              max: Math.max(1, ...values.map(({ value }) => value)),
              show: !compact,
              left: 12,
              bottom: 14,
              textStyle: { color: style.color },
              formatter: (value: number) => shortMoney(value, currency),
              inRange: {
                color: [
                  style.getPropertyValue('--map-1').trim(),
                  style.getPropertyValue('--map-4').trim(),
                ],
              },
              calculable: true,
            },
            series: [
              {
                type: 'map',
                map: 'commerceiq-brazil-states',
                data: values,
                roam: compact ? false : true,
                zoom: 1.02,
                label: { show: false },
                emphasis: {
                  label: { show: true },
                  itemStyle: { areaColor: style.getPropertyValue('--map-hover').trim() },
                },
                itemStyle: {
                  borderColor: style.getPropertyValue('--map-edge').trim(),
                  borderWidth: 1,
                  areaColor: style.getPropertyValue('--elevated').trim(),
                },
              },
            ],
          })
        }
        update()
        chart.on('click', ({ name }) => {
          if (name) onState(name)
        })
        // ECharts 6.1 geo transforms require a nonzero chart size during route transitions.
        const resize = new ResizeObserver(() => {
          if (target.isConnected && target.clientWidth > 0 && target.clientHeight > 0) {
            chart.resize({ width: target.clientWidth, height: target.clientHeight })
          }
        })
        const theme = new MutationObserver(update)
        resize.observe(target)
        theme.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ['data-theme'],
        })
        cleanup = () => {
          resize.disconnect()
          theme.disconnect()
          chart.dispose()
        }
      })
      .catch(() => {
        if (running) setError('The Brazil map is unavailable. Use the state table to drill down.')
      })
    return () => {
      running = false
      cleanup?.()
    }
  }, [values, currency, onState, compact])
  return (
    <>
      {error && (
        <p className="workspace-note" role="alert">
          {error}
        </p>
      )}
      <div
        ref={host}
        className={compact ? 'brazil-map brazil-map-compact' : 'brazil-map'}
        role="img"
        aria-label="Brazilian states shaded by product sales. The table provides keyboard-accessible state filters."
      />
      {!compact && (
        <p className="workspace-note subtle">
          Boundaries from IBGE. Select a state to filter the results.
        </p>
      )}
    </>
  )
}
