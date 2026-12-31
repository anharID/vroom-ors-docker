import type { ReactNode } from 'react'
import { job, point, vehicle, type EditableOperation, type Point, type Scenario } from './model'

type Props = {
  operation: EditableOperation
  scenario: Scenario
  update: (change: Partial<Scenario>) => void
  activePoint: number | null
  pick: (id: number) => void
}

type PointProps = {
  value: Point
  update: (value: Point) => void
  label: string
  active: boolean
  pick: () => void
}

function Coordinates({ value, update, label, active, pick }: PointProps) {
  return <div className="coordinate-row">
    <label>Longitude<input type="number" step="any" min="-180" max="180" value={value.lon}
      aria-label={label + ' longitude'} onChange={(event) => update({ ...value, lon: event.target.value })} /></label>
    <label>Latitude<input type="number" step="any" min="-90" max="90" value={value.lat}
      aria-label={label + ' latitude'} onChange={(event) => update({ ...value, lat: event.target.value })} /></label>
    <button type="button" className="icon-button locate" aria-label={'Pilih lokasi ' + label + ' di peta'}
      title="Pilih di peta" aria-pressed={active} onClick={pick}>⌖</button>
  </div>
}

function NumberInput({ label, value, update, step = '1' }: {
  label: string; value: string; update: (value: string) => void; step?: string
}) {
  return <label>{label}<input type="number" min="0" step={step} value={value} onChange={(event) => update(event.target.value)} /></label>
}

function WindowFields({ from, to, update }: { from: string; to: string; update: (values: { from?: string; to?: string }) => void }) {
  return <>
    <label>Jendela mulai<input type="time" value={from} onChange={(event) => update({ from: event.target.value })} /></label>
    <label>Jendela selesai<input type="time" value={to} onChange={(event) => update({ to: event.target.value })} /></label>
  </>
}

function PointCard({ title, remove, children }: { title: string; remove: () => void; children: ReactNode }) {
  return <fieldset className="point-card">
    <legend>{title}</legend>
    <button type="button" className="icon-button remove" title="Hapus" aria-label={'Hapus ' + title} onClick={remove}>×</button>
    {children}
  </fieldset>
}

export function ScenarioForm({ operation, scenario, update, activePoint, pick }: Props) {
  const renderCoord = (value: Point, label: string, change: (item: Point) => void) =>
    <Coordinates value={value} label={label} update={change} active={activePoint === value.id} pick={() => pick(value.id)} />
  if (operation === 'optimize') {
    return <>
      <div className="section-heading"><h3>Kendaraan</h3><button type="button" className="compact" onClick={() => {
        const id = Math.max(0, ...scenario.vehicles.map((item) => item.id)) + 1
        update({ vehicles: [...scenario.vehicles, vehicle(id)] })
      }}>+ Kendaraan</button></div>
      {scenario.vehicles.map((item) => {
        const change = (patch: Partial<typeof item>) => update({
          vehicles: scenario.vehicles.map((entry) => entry.id === item.id ? { ...entry, ...patch } : entry),
        })
        return <PointCard key={item.id} title={'Kendaraan ' + item.id}
          remove={() => update({ vehicles: scenario.vehicles.filter((entry) => entry.id !== item.id) })}>
          <span className="field-title">Titik mulai</span>
          {renderCoord(item.start, 'mulai kendaraan ' + item.id, (start) => change({ start }))}
          {item.end ? <>
            <div className="section-heading end-point"><span className="field-title">Titik akhir</span>
              <button type="button" className="text-button" onClick={() => change({ end: null })}>Hapus akhir</button></div>
            {renderCoord(item.end, 'akhir kendaraan ' + item.id, (end) => change({ end }))}
          </> : <button type="button" className="text-button end-point" onClick={() => change({ end: point() })}>+ Titik akhir</button>}
          <div className="form-grid">
            <NumberInput label="Kapasitas" value={item.capacity} update={(capacity) => change({ capacity })} />
            <WindowFields from={item.from} to={item.to} update={change} />
          </div>
        </PointCard>
      })}
      <div className="section-heading"><h3>Job</h3><button type="button" className="compact" onClick={() => {
        const id = Math.max(0, ...scenario.jobs.map((item) => item.id)) + 1
        update({ jobs: [...scenario.jobs, job(id)] })
      }}>+ Job</button></div>
      {scenario.jobs.map((item) => {
        const change = (patch: Partial<typeof item>) => update({
          jobs: scenario.jobs.map((entry) => entry.id === item.id ? { ...entry, ...patch } : entry),
        })
        return <PointCard key={item.id} title={'Job ' + item.id}
          remove={() => update({ jobs: scenario.jobs.filter((entry) => entry.id !== item.id) })}>
          {renderCoord(item.location, 'job ' + item.id, (location) => change({ location }))}
          <div className="form-grid">
            <NumberInput label="Layanan (menit)" value={item.service} step="any" update={(service) => change({ service })} />
            <NumberInput label="Muatan" value={item.demand} update={(demand) => change({ demand })} />
            <WindowFields from={item.from} to={item.to} update={change} />
          </div>
        </PointCard>
      })}
    </>
  }

  return <>
    {operation === 'directions' && <label>Preferensi<select value={scenario.preference}
      onChange={(event) => update({ preference: event.target.value })}>
      <option value="recommended">Rekomendasi</option><option value="fastest">Tercepat</option><option value="shortest">Terpendek</option>
    </select></label>}
    {operation === 'isochrones' && <div className="form-grid">
      <label>Jangkauan<select value={scenario.rangeType} onChange={(event) => {
        if (event.target.value === 'distance') update({ rangeType: 'distance', ranges: '2, 5' })
        else update({ rangeType: 'time', ranges: '10, 20' })
      }}><option value="time">Waktu</option><option value="distance">Jarak</option></select></label>
      <label>Batas ({scenario.rangeType === 'time' ? 'menit' : 'km'})<input value={scenario.ranges}
        onChange={(event) => update({ ranges: event.target.value })} aria-describedby="range-hint" /></label>
      <small id="range-hint" className="muted">Pisahkan beberapa batas dengan koma.</small>
    </div>}
    {operation === 'snap' && <NumberInput label="Radius pencarian (m)" value={scenario.radius} step="any" update={(radius) => update({ radius })} />}
    <div className="section-heading"><h3>{operation === 'directions' ? 'Waypoint' : 'Titik'}</h3>
      <button type="button" className="compact" onClick={() => update({ points: [...scenario.points, point()] })}>+ Titik</button></div>
    {scenario.points.map((item, index) => {
      const title = 'Titik ' + (index + 1)
      const change = (value: Point) => update({ points: scenario.points.map((entry) => entry.id === item.id ? value : entry) })
      const move = (offset: number) => {
        const reordered = [...scenario.points]
        const newIndex = index + offset
        reordered[index] = reordered[newIndex]
        reordered[newIndex] = item
        update({ points: reordered })
      }
      return <PointCard key={item.id} title={title} remove={() => update({ points: scenario.points.filter((entry) => entry.id !== item.id) })}>
        {renderCoord(item, title, change)}
        {operation === 'directions' && <div className="waypoint-order">
          <button type="button" className="compact" disabled={index === 0} onClick={() => move(-1)} aria-label={'Naikkan ' + title}>↑</button>
          <button type="button" className="compact" disabled={index === scenario.points.length - 1} onClick={() => move(1)} aria-label={'Turunkan ' + title}>↓</button>
        </div>}
        {operation === 'matrix' && <div className="checkboxes">
          <label><input type="checkbox" checked={item.source} onChange={(event) => change({ ...item, source: event.target.checked })} /> Sumber</label>
          <label><input type="checkbox" checked={item.destination} onChange={(event) => change({ ...item, destination: event.target.checked })} /> Tujuan</label>
        </div>}
      </PointCard>
    })}
  </>
}
