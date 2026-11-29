import { GraphChart, type GraphSeriesOption } from 'echarts/charts'
import { ThumbnailComponent, TooltipComponent } from 'echarts/components'
import { init, use as register, type EChartsType } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { Download, Expand, Minus, Plus, Scan } from 'lucide-react'
import { useEffect, useMemo, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { kindLabels, layout, type Graph, type LineageNode, type NodeKind } from './graph'

register([GraphChart, ThumbnailComponent, TooltipComponent, CanvasRenderer])

const tones: Record<NodeKind, string> = {
  dataset: '#9383ef',
  file: '#53b6bc',
  source: '#63c8ba',
  validation: '#b59ce6',
  transform: '#a58df4',
  table: '#5c9ef9',
  column: '#78b1fc',
  calculation: '#39bbec',
  service: '#40a5ed',
  api: '#518cff',
  metric: '#37d8fd',
  chart: '#74aff4',
  report: '#f0b877',
}

export function downloadFile(url: string, filename: string) {
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
}

function chartLabel(node: LineageNode) {
  if (node.kind === 'file' && node.label.startsWith('olist_'))
    return node.label.replace(/^olist_|_dataset\.csv$/g, '').replaceAll('_', ' ') + ' CSV'
  if (node.kind === 'calculation') return node.label.replace(/ calculation$/, '')
  if (node.kind === 'service') return node.label.replace(/\.py$/, '')
  if (node.kind === 'chart') return node.label.split(' · ')[0]
  if (node.kind === 'api') return node.label.replace(/^(GET|POST) \/api\//, '')
  return node.label
}

export default function LineageChart({
  graph,
  selected,
  filename,
  onSelect,
  onFullscreen,
}: {
  graph: Graph
  selected: string
  filename: string
  onSelect: (id: string) => void
  onFullscreen?: () => void
}) {
  const shell = useRef<HTMLDivElement>(null)
  const instance = useRef<EChartsType | null>(null)
  const layers = useMemo(() => layout(graph), [graph])
  const kinds = useMemo(() => [...new Set(graph.nodes.map((node) => node.kind))], [graph])
  const latest = useRef(onSelect)
  useEffect(() => {
    latest.current = onSelect
  }, [onSelect])

  useEffect(() => {
    const host = shell.current!
    const chart = init(host)
    instance.current = chart
    const render = () => {
      if (!host.clientWidth || !host.clientHeight) return
      const light = document.documentElement.dataset.theme === 'light'
      const vertical = host.clientWidth < 540
      const largest = Math.max(...layers.map((item) => item.length))
      const widthStep =
        (host.clientWidth * 0.82) / Math.max(1, (vertical ? largest : layers.length) - 1)
      const heightStep =
        (host.clientHeight * 0.68) / Math.max(1, (vertical ? layers.length : largest) - 1)
      const width = Math.min(142, Math.max(26, widthStep * 0.85))
      const height = Math.min(31, Math.max(14, heightStep * 0.68))
      const names = new Map(graph.nodes.map((node) => [node.id, chartLabel(node)]))
      chart.resize()
      chart.setOption(
        {
          animation: false,
          tooltip: {
            renderMode: 'richText',
            confine: true,
            valueFormatter: (value: unknown) => String(value ?? ''),
          },
          thumbnail: {
            seriesIndex: 0,
            width: 94,
            height: 60,
            right: 16,
            bottom: 14,
            itemStyle: {
              color: light ? '#e7f0fb' : '#091a34',
              borderColor: '#4c85b6',
              borderWidth: 1,
            },
            windowStyle: {
              color: 'rgba(46, 170, 248, 0.12)',
              borderColor: '#47a6ed',
              borderWidth: 1,
            },
          },
          series: [
            {
              type: 'graph',
              layout: 'none',
              preserveAspect: false,
              roam: true,
              scaleLimit: { min: 0.65, max: 7 },
              left: '9%',
              right: '9%',
              top: '12%',
              bottom: '20%',
              symbol: 'roundRect',
              symbolSize: [width, height],
              edgeSymbol: ['none', 'arrow'],
              edgeSymbolSize: 6,
              label: {
                show: true,
                color: light ? '#1c3153' : '#e4f4ff',
                fontSize: 10,
                overflow: 'truncate',
                width: width - 12,
                formatter: (event) => names.get((event.data as { id: string }).id) ?? '',
              },
              lineStyle: {
                color: light ? '#3477b4' : '#35abff',
                opacity: 0.57,
                width: 1.4,
                curveness: 0.07,
              },
              emphasis: {
                focus: 'adjacency',
                scale: false,
                lineStyle: { width: 2.4, opacity: 0.95 },
              },
              data: layers.flatMap((layer, stage) =>
                layer.map((node, i) => ({
                  id: node.id,
                  name: node.label,
                  value: kindLabels[node.kind],
                  x: widthStep * (vertical ? i - (layer.length - 1) / 2 : stage),
                  y: heightStep * (vertical ? stage : i - (layer.length - 1) / 2),
                  cursor: 'pointer',
                  itemStyle: {
                    color:
                      node.id === selected
                        ? light
                          ? '#c9ebff'
                          : '#103f68'
                        : light
                          ? '#f4f8fe'
                          : '#0a1b37',
                    borderColor: tones[node.kind],
                    borderWidth: node.id === selected ? 2 : 1,
                  },
                })),
              ),
              links: graph.edges.map(({ source, target, relation }) => ({
                source,
                target,
                name: relation,
              })),
            } satisfies GraphSeriesOption,
          ],
        },
        { notMerge: true },
      )
    }
    chart.on('click', (event) => {
      if (event.dataType === 'node') latest.current((event.data as { id: string }).id)
    })
    const resize = new ResizeObserver(render)
    const theme = new MutationObserver(render)
    resize.observe(host)
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    render()
    return () => {
      resize.disconnect()
      theme.disconnect()
      chart.dispose()
      instance.current = null
    }
  }, [graph, layers, selected])

  function zoom(factor: number) {
    const chart = instance.current
    if (!chart) return
    chart.dispatchAction({
      type: 'graphRoam',
      seriesIndex: 0,
      zoom: factor,
      originX: chart.getWidth() / 2,
      originY: chart.getHeight() / 2,
    })
  }

  return (
    <div className="lineage-canvas">
      <div className="lineage-canvas-actions">
        <Button size="icon" aria-label="Zoom in" title="Zoom in" onClick={() => zoom(1.25)}>
          <Plus size={15} />
        </Button>
        <Button size="icon" aria-label="Zoom out" title="Zoom out" onClick={() => zoom(0.8)}>
          <Minus size={15} />
        </Button>
        <Button
          size="icon"
          aria-label="Fit graph"
          title="Fit graph"
          onClick={() => instance.current?.setOption({ series: [{ zoom: 1, center: null }] })}
        >
          <Scan size={15} />
        </Button>
        {onFullscreen && (
          <Button
            size="icon"
            aria-label="Fullscreen graph"
            title="Fullscreen graph"
            onClick={onFullscreen}
          >
            <Expand size={15} />
          </Button>
        )}
        <Button
          size="icon"
          aria-label="Download graph PNG"
          title="Download graph PNG"
          onClick={() => {
            const chart = instance.current
            if (chart)
              downloadFile(
                chart.getDataURL({
                  type: 'png',
                  pixelRatio: 2,
                  backgroundColor:
                    getComputedStyle(shell.current!).getPropertyValue('--surface').trim() ||
                    '#081629',
                }),
                filename + '.png',
              )
          }}
        >
          <Download size={15} />
        </Button>
      </div>
      <div
        className="lineage-graph"
        ref={shell}
        role="img"
        aria-label="Interactive lineage dependency graph"
      />
      <div className="lineage-legend" aria-label="Node colors">
        {kinds.map((kind) => (
          <span key={kind}>
            <i style={{ backgroundColor: tones[kind] }} />
            {kindLabels[kind]}
          </span>
        ))}
      </div>
    </div>
  )
}
