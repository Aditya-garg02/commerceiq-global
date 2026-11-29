import type { DatasetInfo } from '@/lib/api'

export const kindLabels = {
  dataset: 'Dataset',
  file: 'Source file',
  source: 'Source column',
  validation: 'Validation',
  transform: 'Transformation',
  table: 'Table or view',
  column: 'Database column',
  calculation: 'Calculation',
  service: 'Service',
  api: 'API',
  metric: 'Metric',
  chart: 'Visualization',
  report: 'Report',
} as const

export type NodeKind = keyof typeof kindLabels
export type LineageNode = {
  id: string
  kind: NodeKind
  label: string
  description: string
  rows?: number
  missing?: number
  data_type?: string
  nullable?: boolean
  field?: string
  checksum?: string
  worksheet?: string
  preview?: string
  evidence?: string
  sql?: string
  formula?: string
  limitation?: string
  filters?: string[]
  route?: string
  endpoint?: string
  inputs?: string[]
  related?: string
  keys?: string[]
  relationships?: { column: string; table: string; target: string; orphans: number }[]
}
export type Edge = { source: string; target: string; relation: string }
export type Graph = { nodes: LineageNode[]; edges: Edge[] }
export type Lineage = Graph & {
  source: Pick<
    DatasetInfo,
    | 'id'
    | 'name'
    | 'currency'
    | 'kind'
    | 'provenance'
    | 'source'
    | 'coverage'
    | 'imported_at'
    | 'record_count'
  >
  metrics: string[]
  fingerprint: string
  quality_notes: Record<string, unknown>
}
export type Direction = 'both' | 'upstream' | 'downstream'

export function reachable(graph: Graph, selected: string, direction: Exclude<Direction, 'both'>) {
  const index = new Map<string, string[]>()
  for (const edge of graph.edges) {
    const [from, to] =
      direction === 'upstream' ? [edge.target, edge.source] : [edge.source, edge.target]
    const next = index.get(from) ?? []
    next.push(to)
    index.set(from, next)
  }
  const visited = new Set([selected])
  const pending = [selected]
  while (pending.length) {
    for (const id of index.get(pending.pop()!) ?? []) {
      if (visited.has(id)) continue
      visited.add(id)
      pending.push(id)
    }
  }
  return visited
}

export function trace(
  graph: Graph,
  selected: string,
  direction: Direction,
  columns: boolean,
  steps: boolean,
) {
  const upstream =
    direction === 'downstream' ? new Set([selected]) : reachable(graph, selected, 'upstream')
  const downstream =
    direction === 'upstream' ? new Set([selected]) : reachable(graph, selected, 'downstream')
  const visited = new Set([...upstream, ...downstream])
  if (direction === 'both') {
    for (const edge of graph.edges) {
      if (edge.relation === 'used by' && visited.has(edge.source)) visited.add(edge.target)
    }
  }
  const options = graph.nodes.filter((node) => visited.has(node.id))
  const nodes = options.filter(
    (node) =>
      node.id === selected ||
      ((columns || (node.kind !== 'column' && node.kind !== 'source')) &&
        (steps ||
          (node.kind === 'transform' && node.id === 'transform:first-purchase') ||
          (node.kind !== 'validation' && node.kind !== 'transform'))),
  )
  const visible = new Set(nodes.map((node) => node.id))
  const grouped = new Map<string, Edge[]>()
  for (const edge of graph.edges) {
    if (!visited.has(edge.source) || !visited.has(edge.target)) continue
    if (!columns && edge.relation === 'maps to' && edge.source !== selected) continue
    const outgoing = grouped.get(edge.source) ?? []
    outgoing.push(edge)
    grouped.set(edge.source, outgoing)
  }
  const edges = new Map<string, Edge>()
  for (const { id } of nodes) {
    const pending = [...(grouped.get(id) ?? [])]
    const examined = new Set<string>()
    while (pending.length) {
      const edge = pending.pop()!
      if (examined.has(edge.target)) continue
      examined.add(edge.target)
      if (visible.has(edge.target)) {
        edges.set(id + '/' + edge.target, {
          source: id,
          target: edge.target,
          relation:
            edge.source === id ? edge.relation : 'documented dependency through collapsed nodes',
        })
      } else {
        pending.push(...(grouped.get(edge.target) ?? []))
      }
    }
  }
  return { nodes, edges: [...edges.values()] }
}

export function layout(graph: Graph) {
  const incoming = new Map<string, string[]>()
  for (const edge of graph.edges) {
    const parents = incoming.get(edge.target) ?? []
    parents.push(edge.source)
    incoming.set(edge.target, parents)
  }
  const depths = new Map<string, number>()
  function depth(id: string): number {
    const known = depths.get(id)
    if (known !== undefined) return known
    const level = Math.max(0, ...(incoming.get(id) ?? []).map((parent) => depth(parent) + 1))
    depths.set(id, level)
    return level
  }
  const layers: LineageNode[][] = []
  for (const item of graph.nodes) {
    const level = depth(item.id)
    ;(layers[level] ??= []).push(item)
  }
  return layers
}
