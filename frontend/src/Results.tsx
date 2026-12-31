import { useState } from 'react'
import { exportEdgeLimit, exportNetwork, exportNodeLimit, type ExportNetwork } from './exportGraph'
import {
  clockTime, colors, coords, decodeGeometry, distance, duration, errorMessage, list, object, safeJson,
  vehicleMarkers, type Geometry, type MapLine, type MapPoint, type MapPolygon, type Run,
} from './model'

type RecordValue = Record<string, unknown>
const text = (value: unknown) => typeof value === 'string' || typeof value === 'number' ? String(value) : '—'
const colorAt = (index: number) => colors[index % colors.length]

function routeColor(vehicle: unknown, request: RecordValue, index: number) {
  const vehicleIndex = list(request.vehicles).findIndex((item) => object(item).id === vehicle)
  return colorAt(vehicleIndex < 0 ? index : vehicleIndex)
}

function routeSteps(value: unknown) {
  let order = 0
  return list(value).map(object).map((step) => {
    const boundary = step.type === 'start' || step.type === 'end'
    const visit = boundary || (step.type === 'break' && !coords(step.location)) ? null : ++order
    return { step, visit }
  })
}

function submittedOptimizationMarkers(request: RecordValue): MapPoint[] {
  return [
    ...list(request.vehicles).map(object).flatMap((item, index) =>
      vehicleMarkers(coords(item.start), coords(item.end), text(item.id), colorAt(index))),
    ...list(request.jobs).map(object).flatMap((item) => {
      const coord = coords(item.location)
      return coord ? [{ coord, label: 'Job ' + text(item.id), badge: text(item.id) }] : []
    }),
  ]
}

function rangeLabel(value: unknown, request: RecordValue) {
  return request.range_type === 'distance' ? distance(value) : duration(value)
}

export function resultMap(run: Run | undefined) {
  const points: MapPoint[] = []
  const lines: MapLine[] = []
  const polygons: MapPolygon[] = []
  const map: { points: MapPoint[]; lines: MapLine[]; polygons: MapPolygon[]; network?: ExportNetwork } = {
    points, lines, polygons,
  }
  if (!run) return map
  const request = object(safeJson(run.request))
  const data = object(safeJson(run.response))
  const locations = list(run.operation === 'directions' ? request.coordinates : request.locations)
  locations.forEach((input, index) => {
    const coord = coords(input)
    if (coord) points.push({ coord, label: 'Titik ' + (index + 1), badge: String(index + 1) })
  })
  if (errorMessage(run, data)) {
    if (run.operation === 'optimize') points.push(...submittedOptimizationMarkers(request))
    return map
  }
  switch (run.operation) {
    case 'directions':
      list(data.features).map(object).forEach((feature, index) => {
        const geometry = object(feature.geometry)
        if (geometry.type !== 'LineString') return
        const coordinates = list(geometry.coordinates).flatMap((value) => {
          const coord = coords(value)
          return coord ? [coord] : []
        })
        lines.push({ coordinates, color: colorAt(index) })
      })
      break
    case 'isochrones':
      list(data.features).map(object).forEach((feature, index) => {
        const type = object(feature.geometry).type
        if (type !== 'Polygon' && type !== 'MultiPolygon') return
        polygons.push({
          feature: feature as unknown as Geometry,
          color: colorAt(index),
          label: rangeLabel(object(feature.properties).value, request),
        })
      })
      break
    case 'snap':
      locations.forEach((input, index) => {
        const original = coords(input)
        const snapped = coords(object(list(data.locations)[index]).location)
        if (!snapped) return
        points.push({ coord: snapped, label: 'Hasil snap ' + (index + 1), badge: 'S' + (index + 1), color: '#b34f32' })
        if (original) lines.push({ coordinates: [original, snapped], color: '#b34f32', dashed: true })
      })
      break
    case 'optimize':
      list(data.routes).map(object).forEach((route, index) => {
        const color = routeColor(route.vehicle, request, index)
        if (typeof route.geometry === 'string') lines.push({ coordinates: decodeGeometry(route.geometry), color })
        const steps = routeSteps(route.steps)
        const start = coords(steps.find(({ step }) => step.type === 'start')?.step.location)
        const end = coords(steps.find(({ step }) => step.type === 'end')?.step.location)
        points.push(...vehicleMarkers(start, end, text(route.vehicle), color))
        for (const { step, visit } of steps) {
          const coord = coords(step.location)
          if (coord && visit !== null) points.push({
            coord, color, badge: String(visit),
            label: 'Kendaraan ' + text(route.vehicle) + ' · ' + visit + '. ' + stepLabel(step),
          })
        }
      })
      for (const item of list(data.unassigned).map(object)) {
        const coord = coords(item.location)
        if (coord) points.push({ coord, badge: '!', label: stepLabel(item) + ' · belum teralokasi', kind: 'unassigned' })
      }
      if (!points.length) points.push(...submittedOptimizationMarkers(request))
      break
    case 'export':
      map.network = exportNetwork(data)
      break
  }
  return map
}

function stepLabel(step: RecordValue) {
  const labels: Record<string, string> = { start: 'Mulai', end: 'Selesai', job: 'Job', pickup: 'Pickup', delivery: 'Delivery', break: 'Istirahat' }
  const type = typeof step.type === 'string' ? step.type : 'job'
  return (labels[type] ?? type) + (step.id === undefined ? '' : ' ' + text(step.id))
}

function Directions({ data, request }: { data: RecordValue; request: RecordValue }) {
  const features = list(data.features).map(object)
  return features.length ? features.map((feature, index) => {
    const properties = object(feature.properties)
    const summary = object(properties.summary)
    const steps = list(properties.segments).flatMap((segment) => list(object(segment).steps)).map(object)
    return <details className="result-item" key={index} open={index === 0}>
      <summary><Swatch color={colorAt(index)} /> Rute {index + 1} · {distance(summary.distance, typeof request.units === 'string' ? request.units : undefined)} · {duration(summary.duration)}</summary>
      {!!steps.length && <ol className="instruction-list">{steps.map((step, order) => <li key={order}>{text(step.instruction)}</li>)}</ol>}
    </details>
  }) : <p className="muted">Respons tidak memuat rute GeoJSON.</p>
}

function Matrix({ data, request }: { data: RecordValue; request: RecordValue }) {
  const distances = list(data.distances)
  const durations = list(data.durations)
  const first = list(distances[0] ?? durations[0])
  const requestedSources = list(request.sources)
  const requestedDestinations = list(request.destinations)
  const units = typeof request.units === 'string' ? request.units : 'm'
  const sourceCount = Math.max(distances.length, durations.length)
  const [offset, setOffset] = useState(0)
  const pageSize = 25
  if (!sourceCount || !first.length) return <p className="muted">Respons tidak memuat matriks.</p>
  return <>
    {sourceCount > pageSize && <div className="matrix-pages">
      <button type="button" disabled={!offset} onClick={() => setOffset(offset - pageSize)}>Sebelumnya</button>
      <span>Baris {offset + 1}–{Math.min(offset + pageSize, sourceCount)} dari {sourceCount}</span>
      <button type="button" disabled={offset + pageSize >= sourceCount} onClick={() => setOffset(offset + pageSize)}>Berikutnya</button>
    </div>}
    <div className="table-scroll">
      <table>
        <thead><tr><th scope="col">Sumber / Tujuan</th>{first.map((_, col) => <th scope="col" key={col}>Titik {Number(requestedDestinations[col] ?? col) + 1}</th>)}</tr></thead>
        <tbody>{Array.from({ length: Math.min(pageSize, sourceCount - offset) }, (_, index) => {
          const row = index + offset
          return <tr key={row}><th scope="row">Titik {Number(requestedSources[row] ?? row) + 1}</th>{first.map((_, col) => {
            const length = list(distances[row])[col]
            const time = list(durations[row])[col]
            return <td key={col}>{length == null && time == null ? 'Tidak terjangkau' : [
              length != null ? distance(length, units) : null,
              time != null ? duration(time) : null,
            ].filter(Boolean).join(' · ')}</td>
          })}</tr>
        })}</tbody>
      </table>
    </div>
  </>
}

function Snaps({ data, request }: { data: RecordValue; request: RecordValue }) {
  const locations = list(data.locations)
  return <div className="table-scroll"><table>
    <thead><tr><th scope="col">Titik</th><th scope="col">Koordinat awal</th><th scope="col">Koordinat hasil</th><th scope="col">Jalan</th><th scope="col">Jarak snap</th></tr></thead>
    <tbody>{list(request.locations).map((input, index) => {
      const match = object(locations[index])
      const snapped = coords(match.location)
      return <tr key={index}><th scope="row">Titik {index + 1}</th><td>{coords(input)?.join(', ') ?? '—'}</td>
        {snapped ? <><td>{snapped.join(', ')}</td><td>{text(match.name)}</td><td>{distance(match.snapped_distance)}</td></>
          : <td colSpan={3}>Tidak ditemukan dalam radius pencarian.</td>}
      </tr>
    })}</tbody>
  </table></div>
}

function Swatch({ color }: { color: string }) {
  return <span className="swatch" style={{ backgroundColor: color }} aria-hidden="true" />
}

function Optimization({ data, request }: { data: RecordValue; request: RecordValue }) {
  const summary = object(data.summary)
  const routes = list(data.routes).map(object)
  const unassigned = list(data.unassigned).map(object)
  const hasWindows = list(request.vehicles).some((item) => object(item).time_window)
    || list(request.jobs).some((item) => object(item).time_windows)
    || list(request.shipments).some((item) => object(object(item).pickup).time_windows || object(object(item).delivery).time_windows)
  return <>
    <div className="summary-metrics">
      <div><strong>{text(summary.routes ?? routes.length)}</strong><span>Rute</span></div>
      <div><strong>{text(summary.unassigned ?? unassigned.length)}</strong><span>Belum teralokasi</span></div>
      <div><strong>{duration(summary.duration)}</strong><span>Durasi perjalanan</span></div>
      {typeof summary.distance === 'number' && <div><strong>{distance(summary.distance)}</strong><span>Jarak total</span></div>}
    </div>
    {routes.map((route, index) => <details className="result-item" key={index} open={index === 0}>
      <summary><Swatch color={routeColor(route.vehicle, request, index)} /> Kendaraan {text(route.vehicle)} · {duration(route.duration)}
        {typeof route.distance === 'number' && ' · ' + distance(route.distance)}</summary>
      {typeof route.geometry !== 'string' && <p className="muted">Geometri rute tidak tersedia.</p>}
      <div className="table-scroll"><table>
        <thead><tr><th scope="col">Urutan</th><th scope="col">Kunjungan</th><th scope="col">{hasWindows ? 'Perkiraan tiba' : 'Tiba sejak mulai'}</th></tr></thead>
        <tbody>{routeSteps(route.steps).map(({ step, visit }, index) => <tr key={index}>
          <td>{visit ?? '—'}</td><th scope="row">{stepLabel(step)}</th><td>{clockTime(step.arrival)}</td>
        </tr>)}</tbody>
      </table></div>
    </details>)}
    {!!unassigned.length && <div className="unassigned"><strong>Belum teralokasi</strong>
      <ul>{unassigned.map((item, index) => <li key={index}>{stepLabel(item)}</li>)}</ul>
    </div>}
  </>
}

function ExportResult({ data }: { data: RecordValue }) {
  const nodes = typeof data.nodes_count === 'number' ? data.nodes_count : list(data.nodes).length
  const edges = typeof data.edges_count === 'number' ? data.edges_count : list(data.edges).length
  const warning = object(data.warning).message
  const empty = !nodes && !edges
  return <>
    <div className="summary-metrics">
      <div><strong>{nodes.toLocaleString('id-ID')}</strong><span>Simpul</span></div>
      <div><strong>{edges.toLocaleString('id-ID')}</strong><span>Sambungan berarah</span></div>
    </div>
    {empty ? <p className="banner warning">Tidak ada simpul atau sambungan di dalam bbox. Coba geser atau perluas area.</p>
      : <p className="muted">Peta menampilkan skema sambungan antar-simpul. Salin atau unduh data lengkap dari tab Respons.</p>}
    {typeof warning === 'string' && <p className="muted export-note">Pesan ORS: {warning}</p>}
    {(nodes > exportNodeLimit || edges > exportEdgeLimit) && <p className="muted export-note">
      Pratinjau peta dibatasi hingga {exportNodeLimit.toLocaleString('id-ID')} simpul dan {exportEdgeLimit.toLocaleString('id-ID')} sambungan.
    </p>}
  </>
}

export function Results({ run }: { run: Run }) {
  const request = object(safeJson(run.request))
  const data = object(safeJson(run.response))
  const error = errorMessage(run, data)
  if (error) return <p className="banner error" role="alert">{error}</p>
  switch (run.operation) {
    case 'directions': return <Directions data={data} request={request} />
    case 'matrix': return <Matrix data={data} request={request} />
    case 'snap': return <Snaps data={data} request={request} />
    case 'optimize': return <Optimization data={data} request={request} />
    case 'isochrones':
      return <ul className="legend">{list(data.features).map(object).map((feature, index) => {
        const properties = object(feature.properties)
        return <li key={index}><Swatch color={colorAt(index)} /> {rangeLabel(properties.value, request)}
          {typeof properties.group_index === 'number' && ' · Titik ' + (properties.group_index + 1)}</li>
      })}</ul>
    case 'export': return <ExportResult data={data} />
  }
}
