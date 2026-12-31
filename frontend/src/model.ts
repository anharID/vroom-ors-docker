import polyline from '@mapbox/polyline'

export type Coord = [longitude: number, latitude: number]
export type Operation = 'directions' | 'matrix' | 'isochrones' | 'snap' | 'optimize' | 'export'
export type EditableOperation = Exclude<Operation, 'export'>
export type Point = { id: number; lon: string; lat: string; source: boolean; destination: boolean }
export type Vehicle = { id: number; start: Point; end: Point | null; capacity: string; from: string; to: string }
export type Job = { id: number; location: Point; service: string; demand: string; from: string; to: string }
export type Scenario = {
  points: Point[]
  preference: string
  rangeType: 'time' | 'distance'
  ranges: string
  radius: string
  vehicles: Vehicle[]
  jobs: Job[]
}
export type MapPoint = {
  coord: Coord
  label: string
  badge: string
  color?: string
  kind?: 'start' | 'end' | 'home' | 'unassigned'
}
export type MapLine = { coordinates: Coord[]; color: string; dashed?: boolean }
export type Geometry = GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon>
export type MapPolygon = { feature: Geometry; color: string; label: string; dashed?: boolean }
export type Backend = 'local' | 'server'
export const backendLabels: Record<Backend, string> = { local: 'Lokal', server: 'Server' }

export type Run = {
  operation: Operation
  backend: Backend
  request: string
  status: number | null
  elapsed: number
  response: string
}

export const operations: Record<Operation, string> = {
  directions: 'Directions',
  matrix: 'Matrix',
  isochrones: 'Isochrones',
  snap: 'Snap',
  optimize: 'VROOM Optimization',
  export: 'Export',
}
export const colors = ['#4876ee', '#cf624f', '#9965d6', '#bb4e86', '#b47b2c', '#4f77a7']
export const jakarta: Coord = [106.8272, -6.1754]
const points: Coord[] = [jakarta, [106.8131, -6.1352], [106.8456, -6.2088]]
const depots: [Coord, Coord][] = [
  [[106.78661,-6.16858], [106.78661,-6.16858]],
  [[106.87058,-6.1603], [106.87058,-6.1603]],
  [[106.80062,-6.25659], [106.84935,-6.26372]],
]
const deliveryStops: Coord[] = [
  [106.77775, -6.14816], [106.76373, -6.17409], [106.78142, -6.19834], [106.79738, -6.18472], [106.80863, -6.15079],
  [106.86203, -6.13385], [106.88281, -6.14732], [106.9086, -6.1558], [106.89174, -6.17803], [106.86517, -6.18562],
  [106.78518, -6.24724], [106.80209, -6.27012], [106.81665, -6.26351], [106.82874, -6.25394], [106.84618, -6.24463],
]

let nextPoint = 0
export function point(coord?: Coord): Point {
  return { id: ++nextPoint, lon: coord ? coord[0].toFixed(6) : '', lat: coord ? coord[1].toFixed(6) : '', source: true, destination: true }
}

export function vehicle(id: number, coord?: Coord): Vehicle {
  return { id, start: point(coord), end: null, capacity: '', from: '', to: '' }
}

export function job(id: number, coord?: Coord): Job {
  return { id, location: point(coord), service: '0', demand: '', from: '', to: '' }
}

export function preset(operation: EditableOperation): Scenario {

  return {
    points: (operation === 'isochrones' ? points.slice(0, 1) : points.slice(0, 3)).map(point),
    preference: 'recommended',
    rangeType: 'time',
    ranges: '10, 20',
    radius: '350',
    vehicles: operation === 'optimize' ? depots.map(([start, end], index) => ({
      ...vehicle(index + 1, start),
      end: point(end),
      capacity: '5',
    })) : [],
    jobs: operation === 'optimize' ? deliveryStops.map((coord, index) => ({
      ...job(index + 1, coord),
      service: '5',
      demand: '1',
    })) : [],
  }
}

export const exportPreset = { bbox: [[106.808, -6.145], [106.821, -6.13]], id: 'kota-tua-jakarta' }

export function coordinate(input: Point): Coord | null {
  const lon = Number(input.lon)
  const lat = Number(input.lat)
  if (!input.lon.trim() || !input.lat.trim() || !Number.isFinite(lon) || !Number.isFinite(lat) ||
      Math.abs(lon) > 180 || Math.abs(lat) > 90) return null
  return [lon, lat]
}

function requirePoint(input: Point, label: string): Coord {
  const coord = coordinate(input)
  if (!coord) throw new Error(label + ' memerlukan longitude dan latitude yang valid.')
  return coord
}

function timeWindow(from: string, to: string, label: string): [number, number] | undefined {
  if (!from && !to) return undefined
  const seconds = (value: string) => {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return NaN
    const [hour, minute] = value.split(':').map(Number)
    return hour * 3600 + minute * 60
  }
  const start = seconds(from)
  const end = seconds(to)
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
    throw new Error('Periksa jendela waktu ' + label + '.')
  }
  return [start, end]
}

function optionalQuantity(value: string, label: string): number | undefined {
  if (!value.trim()) return undefined
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 4_294_967_295) {
    throw new Error(label + ' harus berupa bilangan bulat dari 0 hingga 4.294.967.295.')
  }
  return parsed
}

export function backendPath(path: string, backend: Backend): string {
  return path + '?backend=' + backend
}

export function endpoint(operation: Operation, backend: Backend): string {
  const path = operation === 'optimize' ? '/api/vroom/optimize' : '/api/ors/' + operation
  return backendPath(path, backend)
}

export function payload(operation: EditableOperation, scenario: Scenario) {
  if (operation === 'optimize') {
    if (!scenario.vehicles.length || !scenario.jobs.length) throw new Error('Tambahkan minimal satu kendaraan dan satu job.')
    if (scenario.vehicles.length > 200 || scenario.jobs.length > 1000) throw new Error('Maksimum 200 kendaraan dan 1.000 job.')
    const useCapacity = scenario.vehicles.some((item) => item.capacity.trim()) || scenario.jobs.some((item) => item.demand.trim())
    return {
      options: { g: true },
      vehicles: scenario.vehicles.map((item) => {
        const label = 'Kendaraan ' + item.id
        const capacity = optionalQuantity(item.capacity, 'Kapasitas ' + label)
        if (useCapacity && capacity === undefined) throw new Error('Isi kapasitas setiap kendaraan saat memakai batas kapasitas.')
        return {
          id: item.id,
          profile: 'driving-car',
          start: requirePoint(item.start, label + ' (mulai)'),
          end: item.end ? requirePoint(item.end, label + ' (akhir)') : undefined,
          capacity: capacity === undefined ? undefined : [capacity],
          time_window: timeWindow(item.from, item.to, label),
        }
      }),
      jobs: scenario.jobs.map((item) => {
        const label = 'Job ' + item.id
        const window = timeWindow(item.from, item.to, label)
        const demand = optionalQuantity(item.demand, 'Muatan ' + label)
        const service = Number(item.service) * 60
        if (!Number.isFinite(service) || service < 0 || service > 4_294_967_295) throw new Error('Periksa durasi layanan ' + label + '.')
        return {
          id: item.id,
          location: requirePoint(item.location, label),
          service: Math.round(service),
          delivery: useCapacity ? [demand ?? 0] : undefined,
          time_windows: window ? [window] : undefined,
        }
      }),
    }
  }

  const locations = scenario.points.map((item, index) => requirePoint(item, 'Titik ' + (index + 1)))
  if (!locations.length) throw new Error('Tambahkan minimal satu titik.')
  switch (operation) {
    case 'directions':
      if (locations.length < 2 || locations.length > 50) throw new Error('Directions memerlukan 2–50 titik.')
      return { coordinates: locations, preference: scenario.preference, instructions: true }
    case 'matrix': {
      const sources = scenario.points.flatMap((item, index) => item.source ? [String(index)] : [])
      const destinations = scenario.points.flatMap((item, index) => item.destination ? [String(index)] : [])
      if (!sources.length || !destinations.length) throw new Error('Pilih minimal satu sumber dan satu tujuan.')
      if (locations.length > 500 || sources.length * destinations.length > 150_000) {
        throw new Error('Matrix mendukung maksimum 500 titik dan 150.000 sel.')
      }
      return { locations, sources, destinations, metrics: ['distance', 'duration'], units: 'm' }
    }
    case 'isochrones': {
      const range = scenario.ranges.split(',').map((value) => Number(value.trim()) * (scenario.rangeType === 'time' ? 60 : 1000))
      if (range.some((value) => !Number.isFinite(value) || value <= 0)) throw new Error('Masukkan batas positif yang dipisah koma.')
      if (locations.length > 2) throw new Error('Isochrones mendukung maksimal dua titik pada form.')
      const limits = [...new Set(range)].sort((a, b) => a - b)
      if (limits.length > 5) throw new Error('Isochrones mendukung maksimal lima batas per titik pada form.')
      return { locations, range: limits, range_type: scenario.rangeType }
    }
    case 'snap': {
      const radius = Number(scenario.radius)
      if (!Number.isFinite(radius) || radius <= 0 || radius > 400) throw new Error('Radius pencarian harus lebih dari 0 dan maksimal 400 m.')
      return { locations, radius }
    }
  }
}

export function vehicleMarkers(start: Coord | null, end: Coord | null, id: string | number, color: string): MapPoint[] {
  if (start && end && start[0] === end[0] && start[1] === end[1]) {
    return [{ coord: start, label: 'Depot kendaraan ' + id + ' · titik mulai dan akhir', badge: '⌂ Depot ' + id, color, kind: 'home' }]
  }
  const markers: MapPoint[] = []
  if (start) markers.push({ coord: start, label: 'Mulai kendaraan ' + id, badge: 'Mulai ' + id, color, kind: 'start' })
  if (end) markers.push({ coord: end, label: 'Akhir kendaraan ' + id, badge: 'Akhir ' + id, color, kind: 'end' })
  return markers
}

export function scenarioMarkers(operation: EditableOperation, scenario: Scenario): MapPoint[] {
  if (operation === 'optimize') {
    return [
      ...scenario.vehicles.flatMap((item, index) =>
        vehicleMarkers(coordinate(item.start), item.end && coordinate(item.end), item.id, colors[index % colors.length])),
      ...scenario.jobs.flatMap((item) => {
        const coord = coordinate(item.location)
        return coord ? [{ coord, label: 'Job ' + item.id, badge: String(item.id) }] : []
      }),
    ]
  }
  return scenario.points.flatMap((input, index) => {
    const coord = coordinate(input)
    return coord ? [{ coord, label: 'Titik ' + (index + 1), badge: String(index + 1) }] : []
  })
}

export function decodeGeometry(geometry: string): Coord[] {
  try {
    return polyline.decode(geometry).map(([lat, lon]) => [lon, lat])
  } catch {
    return []
  }
}

export function safeJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

export function object(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>
  return {}
}

export function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

export function coords(value: unknown): Coord | null {
  if (!Array.isArray(value)) return null
  const [lon, lat] = value
  if (typeof lon !== 'number' || typeof lat !== 'number' || !Number.isFinite(lon) || !Number.isFinite(lat) ||
      Math.abs(lon) > 180 || Math.abs(lat) > 90) return null
  return [lon, lat]
}

const numberFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 })

export function distance(value: unknown, units = 'm'): string {
  if (typeof value !== 'number') return '—'
  return value >= 1000 && units === 'm'
    ? numberFormat.format(value / 1000) + ' km'
    : numberFormat.format(value) + ' ' + units
}

export function duration(value: unknown): string {
  if (typeof value !== 'number') return '—'
  if (value < 60) return numberFormat.format(value) + ' dtk'
  const minutes = Math.round(value / 60)
  return minutes >= 60 ? Math.floor(minutes / 60) + ' j ' + (minutes % 60) + ' mnt' : minutes + ' mnt'
}

export function clockTime(value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
  const seconds = Math.floor(value)
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((part) => String(part).padStart(2, '0')).join(':')
}

export function errorMessage(run: Run, data: Record<string, unknown>): string | null {
  if (run.status === null) return run.response
  const nested = object(data.error)
  if (typeof data.error === 'string') return data.error
  if (typeof nested.message === 'string') return (nested.code ? 'Kode ' + nested.code + ' · ' : '') + nested.message
  if (run.status < 200 || run.status >= 300) return 'Layanan mengembalikan HTTP ' + run.status + '.'
  if (run.operation === 'optimize' && data.code !== 0) {
    return typeof data.code === 'number' ? 'VROOM mengembalikan kode ' + data.code + '.' : 'Respons VROOM tidak memuat kode hasil.'
  }
  return null
}
