import { MapChart } from 'echarts/charts'
import { TooltipComponent } from 'echarts/components'
import { init, registerMap, use as registerComponents, type EChartsType } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { Minus, Plus, RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { drawWorldMesh, makeLandPaths, type WorldGeometry } from './worldMesh'

registerComponents([MapChart, TooltipComponent, CanvasRenderer])

export type MapValue = { code: string; name: string; value: number }
let cached: Promise<WorldGeometry> | undefined

function loadBoundaries() {
  cached ??= fetch('/world-countries.geojson')
    .then(async (response) => {
      if (!response.ok) throw new Error('Could not load boundaries.')
      return (await response.json()) as WorldGeometry
    })
    .catch((error: unknown) => {
      cached = undefined
      throw error
    })
  return cached
}

export default function WorldMap({
  values,
  format,
  onSelect,
  title,
  scale = 'log',
  selected,
  digital = false,
  inspection = false,
}: {
  values: MapValue[]
  format: (n: number) => string
  onSelect: (code: string) => void
  title: string
  scale?: 'log' | 'linear'
  selected?: string
  digital?: boolean
  inspection?: boolean
}) {
  const host = useRef<HTMLDivElement>(null)
  const markers = useRef<HTMLDivElement>(null)
  const mesh = useRef<HTMLCanvasElement>(null)
  const chartRef = useRef<EChartsType>(null)
  const zoom = useRef(1)
  const center = useRef<number[] | null>(null)
  const refreshMarkers = useRef<() => void>(() => undefined)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  useEffect(() => {
    let active = true
    let cleanup: (() => void) | undefined
    loadBoundaries()
      .then((geometry) => {
        if (!active || !host.current) return
        const target = host.current
        registerMap('commerceiq-world', geometry as unknown as Parameters<typeof registerMap>[1])
        const chart = init(target, null, {
          width: Math.max(1, target.clientWidth),
          height: Math.max(1, target.clientHeight),
        })
        chartRef.current = chart
        const byCode = new Map(values.map((entry) => [entry.code, entry]))
        const meshCanvas = mesh.current
        const paths = meshCanvas ? makeLandPaths(geometry, new Set(byCode.keys())) : undefined
        let meshFrame = 0
        const labels = new Map(
          geometry.features.map(({ properties }) => [properties.name, properties.label]),
        )
        const scaled = (value: number) =>
          scale === 'log' ? Math.log1p(Math.max(0, value)) : Math.max(0, value)
        const magnitude = values.map(({ value }) => scaled(value))
        const low = magnitude.length ? Math.min(...magnitude) : 0
        const high = magnitude.length ? Math.max(...magnitude) : 0
        const band = (value: number) =>
          high > low ? Math.min(4, Math.floor((5 * (scaled(value) - low)) / (high - low))) : 2
        const mapWidth = () =>
          Math.max(
            1,
            Math.floor(
              Math.min(
                target.clientWidth * (digital ? 0.97 : 0.94),
                target.clientHeight * (digital ? 1.9 : 1.94),
              ),
            ),
          )
        const markerCodes = new Set(
          [...values]
            .sort((a, b) => b.value - a.value)
            .slice(0, 5)
            .map(({ code }) => code),
        )
        if (selected && byCode.has(selected)) markerCodes.add(selected)
        const placeMarkers = () => {
          if (meshCanvas && paths) {
            cancelAnimationFrame(meshFrame)
            meshFrame = requestAnimationFrame(() =>
              drawWorldMesh(meshCanvas, chart, paths, getComputedStyle(target)),
            )
          }
          const layer = markers.current
          if (!layer) return
          layer.replaceChildren(
            ...Array.from(markerCodes).flatMap((code) => {
              const position = chart.convertToPixel({ seriesId: 'world' }, code)
              if (!Array.isArray(position) || !position.every(Number.isFinite)) return []
              const [left, top] = position
              const marker = document.createElement('span')
              marker.dataset.economy = code
              marker.dataset.selected = String(code === selected)
              marker.style.left = left + 'px'
              marker.style.top = top + 'px'
              return [marker]
            }),
          )
        }
        refreshMarkers.current = placeMarkers
        const render = () => {
          const style = getComputedStyle(target)
          const token = (key: string) => style.getPropertyValue(key).trim()
          const colors = ['--map-1', '--map-2', '--map-3', '--map-4', '--map-5'].map(token)
          chart.setOption({
            animation: !matchMedia('(prefers-reduced-motion: reduce)').matches,
            animationDuration: 170,
            tooltip: {
              trigger: 'item',
              confine: true,
              renderMode: 'richText',
              backgroundColor: token('--elevated'),
              borderColor: token('--border-strong'),
              textStyle: { color: token('--text') },
              formatter: (args: unknown) => {
                const code = (args as { name: string }).name
                const row = byCode.get(code)
                return row
                  ? `${row.name}\n${format(row.value)}`
                  : `${labels.get(code) ?? code}\nUnavailable for this selection`
              },
            },
            series: [
              {
                id: 'world',
                type: 'map',
                map: 'commerceiq-world',
                roam: inspection ? true : 'move',
                zoom: zoom.current,
                center: center.current ?? undefined,
                layoutCenter: ['50%', digital ? '50%' : '52%'],
                layoutSize: mapWidth(),
                scaleLimit: { min: 1, max: 4 },
                silent: false,
                label: { show: false },
                itemStyle: {
                  areaColor: token('--map-empty'),
                  borderColor: token('--map-edge'),
                  borderWidth: digital ? 0.72 : 0.65,
                },
                emphasis: {
                  label: { show: false },
                  itemStyle: {
                    areaColor: token('--map-hover'),
                    borderColor: token(digital ? '--electric' : '--text'),
                    borderWidth: digital ? 1.45 : 1,
                  },
                },
                data: values.map(({ code, value }) => ({
                  name: code,
                  value,
                  itemStyle: {
                    areaColor: colors[band(value)],
                    ...(digital && {
                      borderColor: token('--command-map-report-edge'),
                      borderWidth: 0.9,
                      shadowBlur: 3,
                      shadowColor: token('--command-map-glow'),
                    }),
                    ...(code === selected && {
                      borderColor: token('--map-hover'),
                      borderWidth: 1.6,
                      shadowBlur: digital ? 8 : 6,
                      shadowColor: token('--electric'),
                    }),
                  },
                })),
              },
            ],
          })
          placeMarkers()
        }
        render()
        chart.on('click', ({ name }) => {
          if (byCode.has(name)) onSelect(name)
        })
        chart.on('georoam', () => {
          const option = chart.getOption() as { series?: { center?: number[]; zoom?: number }[] }
          center.current = option.series?.[0]?.center ?? null
          zoom.current = option.series?.[0]?.zoom ?? zoom.current
          placeMarkers()
        })
        const resize = new ResizeObserver(() => {
          if (target.isConnected && target.clientWidth > 0 && target.clientHeight > 0) {
            chart.resize({ width: target.clientWidth, height: target.clientHeight })
            chart.setOption({ series: [{ id: 'world', layoutSize: mapWidth() }] })
            placeMarkers()
          }
        })
        resize.observe(target)
        const theme = new MutationObserver(render)
        theme.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ['data-theme'],
        })
        cleanup = () => {
          resize.disconnect()
          cancelAnimationFrame(meshFrame)
          theme.disconnect()
          chart.dispose()
          chartRef.current = null
          refreshMarkers.current = () => undefined
          markers.current?.replaceChildren()
        }
        setStatus('ready')
      })
      .catch(() => {
        if (active) setStatus('error')
      })
    return () => {
      active = false
      cleanup?.()
    }
  }, [values, format, onSelect, scale, selected, digital, inspection])

  function zoomTo(amount: number) {
    zoom.current = Math.min(4, Math.max(1, zoom.current * amount))
    chartRef.current?.setOption({ series: [{ id: 'world', zoom: zoom.current }] })
    refreshMarkers.current()
  }

  function reset() {
    zoom.current = 1
    center.current = null
    chartRef.current?.setOption({ series: [{ id: 'world', zoom: 1, center: null }] })
    refreshMarkers.current()
  }

  return (
    <div className={digital ? 'world-map-wrap digital-world-map' : 'world-map-wrap'}>
      {digital && <div className="digital-map-grid" aria-hidden="true" />}
      <div
        ref={host}
        className="world-map-canvas"
        role="img"
        aria-label={title}
        aria-description="Highlighted points locate reporting economies. Use the country table for keyboard selection."
      />
      {digital && <canvas className="digital-world-mesh" ref={mesh} aria-hidden="true" />}
      <div className="world-map-markers" ref={markers} aria-hidden="true" />
      {status === 'loading' && (
        <div className="map-feedback subtle" role="status">
          Loading boundaries…
        </div>
      )}
      {status === 'error' && (
        <div className="map-feedback subtle" role="alert">
          Map boundaries are unavailable. The country table is still available.
        </div>
      )}
      {status === 'ready' && (
        <div className="world-map-tools" aria-label="Map zoom controls">
          <Button size="icon" aria-label="Zoom in" onClick={() => zoomTo(1.25)}>
            <Plus size={15} />
          </Button>
          <Button size="icon" aria-label="Zoom out" onClick={() => zoomTo(0.8)}>
            <Minus size={15} />
          </Button>
          <Button size="icon" aria-label="Reset map" onClick={reset}>
            <RotateCcw size={14} />
          </Button>
        </div>
      )}
      <div
        className="map-legend"
        aria-label={scale === 'log' ? 'Logarithmic color scale' : 'Linear color scale'}
      >
        <span>Lower</span>
        <span className="map-swatches" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
        </span>
        <span>Higher</span>
        <span className="map-missing" />
        <span>Unavailable</span>
      </div>
    </div>
  )
}
