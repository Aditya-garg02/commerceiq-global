import type { EChartsType } from 'echarts/core'

type Position = number[]
type Polygon = Position[][]
type Boundary =
  { type: 'Polygon'; coordinates: Polygon } | { type: 'MultiPolygon'; coordinates: Polygon[] }
export type WorldGeometry = {
  features: { properties: { name: string; label: string }; geometry: Boundary }[]
}

export function makeLandPaths(geometry: WorldGeometry, reporting: ReadonlySet<string>) {
  const land = new Path2D()
  const reported = new Path2D()
  for (const feature of geometry.features) {
    const boundary = feature.geometry
    const polygons = boundary.type === 'Polygon' ? [boundary.coordinates] : boundary.coordinates
    const path = new Path2D()
    for (const polygon of polygons) {
      for (const ring of polygon) {
        if (!ring.length) continue
        path.moveTo(ring[0][0], ring[0][1])
        for (const [longitude, latitude] of ring.slice(1)) path.lineTo(longitude, latitude)
        path.closePath()
      }
    }
    land.addPath(path)
    if (reporting.has(feature.properties.name)) reported.addPath(path)
  }
  return { land, reported }
}

export function drawWorldMesh(
  canvas: HTMLCanvasElement,
  chart: EChartsType,
  paths: ReturnType<typeof makeLandPaths>,
  theme: CSSStyleDeclaration,
) {
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  if (!width || !height) return
  const origin = chart.convertToPixel({ seriesId: 'world' }, [0, 0])
  const unit = chart.convertToPixel({ seriesId: 'world' }, [1, 1])
  if (
    !Array.isArray(origin) ||
    !Array.isArray(unit) ||
    ![...origin, ...unit].every(Number.isFinite)
  )
    return
  const context = canvas.getContext('2d')
  if (!context) return
  const ratio = Math.min(2, devicePixelRatio || 1)
  const pixelsWide = Math.round(width * ratio)
  const pixelsHigh = Math.round(height * ratio)
  if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
    canvas.width = pixelsWide
    canvas.height = pixelsHigh
  }
  context.setTransform(ratio, 0, 0, ratio, 0, 0)
  context.clearRect(0, 0, width, height)
  const projection = new DOMMatrix([unit[0] - origin[0], 0, 0, unit[1] - origin[1], ...origin])
  const tile = document.createElement('canvas')
  tile.width = tile.height = 5
  const dot = tile.getContext('2d')
  if (!dot) return

  const paint = (path: Path2D, color: string, radius: number) => {
    dot.clearRect(0, 0, tile.width, tile.height)
    dot.fillStyle = color
    dot.beginPath()
    dot.arc(2.5, 2.5, radius, 0, 2 * Math.PI)
    dot.fill()
    const pattern = context.createPattern(tile, 'repeat')
    if (!pattern) return
    const clipped = new Path2D()
    clipped.addPath(path, projection)
    context.fillStyle = pattern
    context.fill(clipped, 'evenodd')
  }

  paint(paths.land, theme.getPropertyValue('--command-map-dots').trim(), 0.68)
  paint(paths.reported, theme.getPropertyValue('--command-map-data-dots').trim(), 1.05)
}
