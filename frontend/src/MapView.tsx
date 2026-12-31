import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { ExportNetwork } from './exportGraph'
import { jakarta, type Coord, type MapLine, type MapPoint, type MapPolygon } from './model'

export type TileConfig = { tileUrl: string; tileAttribution: string }

type Props = {
  points: MapPoint[]
  lines: MapLine[]
  polygons: MapPolygon[]
  network?: ExportNetwork
  fit: number
  config: TileConfig | null
  onPick: (coord: Coord) => void
}

function latLng(coord: Coord): L.LatLngTuple {
  return [coord[1], coord[0]]
}

function label(text: string) {
  const node = document.createElement('span')
  node.textContent = text
  return node
}

function addMarkers(layer: L.FeatureGroup, points: MapPoint[]) {
  const groups = new Map<string, MapPoint[]>()
  for (const point of points) {
    const key = point.coord.join(',')
    const group = groups.get(key)
    if (group) group.push(point)
    else groups.set(key, [point])
  }
  for (const group of groups.values()) {
    const stack = document.createElement('div')
    stack.className = 'map-pin-stack'
    for (const point of group) {
      const pin = label(point.badge)
      pin.className = 'map-pin'
      pin.dataset.kind = point.kind ?? 'waypoint'
      if (point.color) pin.style.setProperty('--pin-color', point.color)
      stack.append(pin)
    }
    const description = group.map((point) => point.label).join('\n')
    const tooltip = label(description)
    tooltip.className = 'map-pin-tooltip'
    L.marker(latLng(group[0].coord), {
      icon: L.divIcon({ html: stack, className: 'map-marker', iconSize: [24, 24], iconAnchor: [12, 12] }),
      alt: description,
      title: description,
    }).bindTooltip(tooltip, { direction: 'top', offset: [0, -15] }).addTo(layer)
  }
}

function attribution(config: TileConfig) {
  const root = label(config.tileAttribution)
  if (config.tileUrl.startsWith('https://tile.openstreetmap.org/')) {
    const link = document.createElement('a')
    link.href = 'https://www.openstreetmap.org/copyright'
    link.textContent = config.tileAttribution
    root.replaceChildren(link)
  }
  return root.outerHTML
}

function MapView({ points, lines, polygons, network, fit, config, onPick }: Props) {
  const element = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const overlays = useRef<L.FeatureGroup | null>(null)
  const pick = useRef(onPick)
  const [tileFailed, setTileFailed] = useState(false)
  pick.current = onPick

  useEffect(() => {
    if (!element.current) return
    const instance = L.map(element.current).setView(latLng(jakarta), 12)
    map.current = instance
    overlays.current = L.featureGroup().addTo(instance)
    instance.on('click', ({ latlng }: L.LeafletMouseEvent) => {
      const wrapped = latlng.wrap()
      pick.current([wrapped.lng, wrapped.lat])
    })
    const observer = new ResizeObserver(() => instance.invalidateSize({ debounceMoveend: true }))
    observer.observe(element.current)
    return () => {
      observer.disconnect()
      instance.remove()
      map.current = null
      overlays.current = null
    }
  }, [])

  useEffect(() => {
    const instance = map.current
    if (!config?.tileUrl || !instance) return
    const tiles = L.tileLayer(config.tileUrl, { attribution: attribution(config), maxNativeZoom: 19, maxZoom: 20 })
    let loaded = false
    let failed = false
    const start = () => { loaded = false; failed = false }
    tiles.on('loading', start)
    tiles.on('tileload', () => { loaded = true })
    tiles.on('tileerror', () => { failed = true; if (!loaded) setTileFailed(true) })
    tiles.on('load', () => setTileFailed(failed && !loaded))
    tiles.addTo(instance)
    return () => { tiles.remove() }
  }, [config])

  useEffect(() => {
    const layer = overlays.current
    if (!layer) return
    layer.clearLayers()
    for (const { feature, color, label: tooltip, dashed } of polygons) {
      L.geoJSON(feature, {
        style: { color, weight: 2, fillOpacity: dashed ? 0.06 : 0.15, dashArray: dashed ? '6 5' : undefined,
          className: dashed ? 'export-bounds' : undefined, interactive: false },
      }).bindTooltip(label(tooltip)).addTo(layer)
    }
    if (network?.edges.length) {
      L.polyline(network.edges.map((edge) => edge.map(latLng)), {
        color: '#315dcd', weight: 2, opacity: 0.7, className: 'export-edges', interactive: false,
      }).addTo(layer)
    }
    for (const coord of network?.nodes ?? []) {
      L.circleMarker(latLng(coord), {
        radius: 1.8, stroke: false, fillColor: '#23469f', fillOpacity: 0.74, className: 'export-node', interactive: false,
      }).addTo(layer)
    }
    for (const { coordinates, color, dashed } of lines) {
      if (coordinates.length > 1) L.polyline(coordinates.map(latLng), {
        color, weight: dashed ? 2 : 5, opacity: 0.9, dashArray: dashed ? '5 7' : undefined,
        interactive: false,
      }).addTo(layer)
    }
    addMarkers(layer, points)
  }, [points, lines, polygons, network])

  useEffect(() => {
    const bounds = overlays.current?.getBounds()
    if (bounds?.isValid()) map.current?.fitBounds(bounds, { padding: [32, 32], maxZoom: 15 })
  }, [fit])

  return (
    <div className="map-frame">
      <div className="map-canvas" ref={element} aria-label="Peta titik dan hasil routing" />
      {config && (!config.tileUrl || tileFailed) && (
        <div className="map-notice" role="status">
          {config.tileUrl ? 'Tile peta tidak dapat dimuat.' : 'Tile peta dinonaktifkan.'}
        </div>
      )}
    </div>
  )
}

export function MapWorkspace({ instruction, onFit, ...props }: Props & { instruction: string; onFit: () => void }) {
  const section = useRef<HTMLElement>(null)
  const [fullscreen, setFullscreen] = useState(false)
  const [fallback, setFallback] = useState(false)

  useEffect(() => {
    const change = () => setFullscreen(document.fullscreenElement === section.current)
    document.addEventListener('fullscreenchange', change)
    return () => document.removeEventListener('fullscreenchange', change)
  }, [])

  useEffect(() => {
    if (!fallback) return
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setFallback(false) }
    document.addEventListener('keydown', close)
    return () => {
      document.body.style.overflow = overflow
      document.removeEventListener('keydown', close)
    }
  }, [fallback])

  async function toggleFullscreen() {
    const target = section.current
    if (!target) return
    if (fallback) { setFallback(false); return }
    if (document.fullscreenElement === target) {
      await document.exitFullscreen()
      return
    }
    try {
      if (!target.requestFullscreen) { setFallback(true); return }
      await target.requestFullscreen()
    } catch {
      setFallback(true)
    }
  }

  const expanded = fullscreen || fallback
  return <section className={'surface map' + (fallback ? ' map-fullscreen-fallback' : '')} ref={section}>
    <div className="map-heading">
      <div><h2>Peta</h2><p className="muted">{instruction}</p></div>
      <div className="map-actions">
        <button type="button" className="compact" disabled={!props.points.length && !props.lines.length && !props.polygons.length}
          onClick={onFit}>Paskan peta</button>
        <button type="button" className="compact" onClick={() => void toggleFullscreen()}>
          {expanded ? 'Keluar layar penuh' : 'Layar penuh'}
        </button>
      </div>
    </div>
    <MapView {...props} />
  </section>
}
