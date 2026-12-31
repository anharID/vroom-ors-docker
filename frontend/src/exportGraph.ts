import { coords, list, object, safeJson, type Coord, type MapPolygon } from './model'

export const exportNodeLimit = 1500
export const exportEdgeLimit = 3000

export type ExportNetwork = { nodes: Coord[]; edges: [Coord, Coord][] }

export function exportBounds(body: string): MapPolygon[] {
  const [first, second] = list(object(safeJson(body)).bbox)
  const lower = coords(first)
  const upper = coords(second)
  if (!lower || !upper || lower[0] >= upper[0] || lower[1] >= upper[1]) return []
  const [west, south] = lower
  const [east, north] = upper
  return [{
    color: '#416ad0',
    dashed: true,
    label: 'Area Export',
    feature: {
      type: 'Feature',
      properties: {},
      geometry: { type: 'Polygon', coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]] },
    },
  }]
}

export function exportNetwork(body: Record<string, unknown>): ExportNetwork {
  const locations = new Map<string | number, Coord>()
  const nodes: Coord[] = []
  for (const entry of list(body.nodes)) {
    const node = object(entry)
    const location = coords(node.location)
    const id = node.nodeId
    if (!location || (typeof id !== 'string' && typeof id !== 'number')) continue
    locations.set(id, location)
    if (nodes.length < exportNodeLimit) nodes.push(location)
  }

  const edges: [Coord, Coord][] = []
  for (const entry of list(body.edges).slice(0, exportEdgeLimit)) {
    const { fromId, toId } = object(entry)
    if ((typeof fromId !== 'string' && typeof fromId !== 'number') ||
        (typeof toId !== 'string' && typeof toId !== 'number')) continue
    const from = locations.get(fromId)
    const to = locations.get(toId)
    if (from && to) edges.push([from, to])
  }
  return { nodes, edges }
}

