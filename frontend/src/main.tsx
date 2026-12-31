import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { MapWorkspace, type TileConfig } from './MapView'
import { JsonEditor, JsonPanel } from './JsonPanel'
import { Documentation } from './Documentation'
import { exportBounds } from './exportGraph'
import { Results, resultMap } from './Results'
import { ScenarioForm } from './ScenarioForm'
import {
  endpoint, exportPreset, job, object, operations, payload, point, preset, safeJson, scenarioMarkers,
  type Coord, type EditableOperation, type Operation, type Run, type Scenario,
} from './model'
import './styles.css'

type Health = { ors: string; vroom: string; metadata: unknown }
type Panel = 'result' | 'request' | 'response'

function useHealth() {
  const [health, setHealth] = useState<Health>({ ors: 'Memeriksa', vroom: 'Memeriksa', metadata: null })
  useEffect(() => {
    let alive = true
    let timer: number
    const controller = new AbortController()
    const check = async () => {
      const [orsCheck, vroomCheck, statusCheck] = await Promise.allSettled([
        fetch('/api/ors/health', { signal: controller.signal }),
        fetch('/api/vroom/health', { signal: controller.signal }),
        fetch('/api/ors/status', { signal: controller.signal }),
      ])
      const ors = orsCheck.status === 'fulfilled' ? orsCheck.value : null
      const vroom = vroomCheck.status === 'fulfilled' ? vroomCheck.value : null
      const status = statusCheck.status === 'fulfilled' ? statusCheck.value : null
      const orsBody = object(await ors?.json().catch(() => null))
      const metadata = status?.ok ? await status.json().catch(() => null) : null
      if (!alive) return
      setHealth({
        ors: ors?.ok && orsBody.status === 'ready' ? 'Graph siap' :
          !ors || ors.status === 502 ? 'Tidak terhubung' :
          ors.status === 504 ? 'Waktu tunggu habis' : 'Graph belum siap',
        vroom: vroom?.ok ? 'Aktif' :
          !vroom || vroom.status === 502 ? 'Tidak terhubung' :
          vroom.status === 504 ? 'Waktu tunggu habis' : 'HTTP ' + vroom.status,
        metadata,
      })
      timer = window.setTimeout(check, 8000)
    }
    void check()
    return () => { alive = false; window.clearTimeout(timer); controller.abort() }
  }, [])
  return health
}

function HealthPanel({ health }: { health: Health }) {
  const metadata = object(health.metadata)
  const engine = object(metadata.engine)
  const profiles = Object.keys(object(metadata.profiles))
  return <details className="health">
    <summary aria-label="Status layanan dan graph">
      <span className="health-item"><i className={health.ors === 'Graph siap' ? 'ready' : ''} />ORS <strong>{health.ors}</strong></span>
      <span className="health-item"><i className={health.vroom === 'Aktif' ? 'ready' : ''} />VROOM <strong>{health.vroom}</strong></span>
      <span className="health-expand" aria-hidden="true">▾</span>
    </summary>
    <div className="health-detail">
      <h2>Status ORS</h2>
      {!!profiles.length && <p>Profil {profiles.join(', ')}</p>}
      {typeof engine.version === 'string' && <p>Versi {engine.version}</p>}
      {health.metadata ? <pre>{JSON.stringify(health.metadata, null, 2)}</pre> : <p className="muted">Metadata graph belum tersedia.</p>}
      <p className="muted">Status VROOM memakai endpoint health. Jalankan Optimization untuk memeriksa koneksinya ke ORS.</p>
    </div>
  </details>
}

function shellQuote(value: string) {
  return "'" + value.replaceAll("'", "'\"'\"'") + "'"
}

function curl(run: Run) {
  return 'curl -i -X POST ' + shellQuote(window.location.origin + endpoint(run.operation)) +
    ' -H ' + shellQuote('Content-Type: application/json') + ' --data-binary ' + shellQuote(run.request)
}

function download(run: Run) {
  const extension = safeJson(run.response) === null ? 'txt' : 'json'
  const url = URL.createObjectURL(new Blob([run.response], { type: 'text/plain;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = run.operation + '-response.' + extension
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function Inspector({ run, pending, panel, setPanel }: {
  run?: Run; pending: boolean; panel: Panel; setPanel: (value: Panel) => void
}) {
  const [copy, setCopy] = useState('')
  if (!run && !pending) return <section className="surface inspector empty">
    <h2>Hasil pengujian</h2><p className="muted">Jalankan skenario untuk melihat hasil dan respons layanan.</p>
  </section>
  if (!run) return <section className="surface inspector empty" aria-live="polite">
    <h2>Hasil pengujian</h2><p className="muted">Menunggu respons layanan…</p>
  </section>

  const apiCode = object(safeJson(run.response)).code
  const success = run.status !== null && run.status >= 200 && run.status < 300 &&
    (run.operation !== 'optimize' || apiCode === 0)
  return <section className="surface inspector">
    <div className="inspector-heading">
      <div><h2>Hasil pengujian</h2><p className="request-path">POST {endpoint(run.operation)}</p></div>
      <div className="inspector-actions">
        <span className={'status-tag ' + (success ? 'success' : 'failure')}>{run.status === null ? 'Koneksi gagal' : 'HTTP ' + run.status}</span>
        <span className="elapsed">{run.elapsed.toLocaleString('id-ID')} ms</span>
        <button type="button" onClick={async () => {
          try { await navigator.clipboard.writeText(curl(run)); setCopy('cURL disalin.') }
          catch { setCopy('Pilih dan salin perintah dari tab Request.'); setPanel('request') }
        }}>Salin cURL</button>
      </div>
    </div>
    <div className="inspector-tabs" aria-label="Tampilan hasil">
      {([['result', 'Hasil'], ['request', 'Request'], ['response', 'Respons']] as const).map(([value, label]) =>
        <button type="button" key={value} aria-pressed={panel === value} onClick={() => setPanel(value)}>{label}</button>)}
      <span className="copy-message" role="status">{copy}</span>
    </div>
    <div className="inspector-content">
      {panel === 'result' ? <Results run={run} /> : <>
        <JsonPanel key={panel} body={panel === 'request' ? run.request : run.response}
          label={panel === 'request' ? 'Salin payload' : 'Salin respons'}
          actions={panel === 'response' && <button type="button" className="compact" onClick={() => download(run)}>Unduh respons</button>} />
        {panel === 'request' && <details className="curl"><summary>Perintah cURL (Bash)</summary><pre>{curl(run)}</pre></details>}
      </>}
    </div>
  </section>
}

type Theme = 'light' | 'dark'
const themeKey = 'ors-vroom-theme'

function initialTheme(): Theme {
  try {
    const saved = localStorage.getItem(themeKey)
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    // Storage may be unavailable in a restricted browser.
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

const documentationPath = '/dokumentasi'
const isDocumentation = () => window.location.pathname.replace(/\/$/, '') === documentationPath

function App() {
  const [showDocs, setShowDocs] = useState(isDocumentation)
  const [theme, setTheme] = useState<Theme>(initialTheme)

  useEffect(() => {
    const onHistory = () => setShowDocs(isDocumentation())
    window.addEventListener('popstate', onHistory)
    return () => window.removeEventListener('popstate', onHistory)
  }, [])

  useEffect(() => {
    document.title = showDocs ? 'Dokumentasi ORS dan VROOM' : 'ORS & VROOM'
  }, [showDocs])

  function navigate(event: MouseEvent<HTMLAnchorElement>, path: string) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    if (window.location.pathname + window.location.hash === path) return
    window.history.pushState(null, '', path)
    setShowDocs(path === documentationPath)
    window.scrollTo(0, 0)
  }

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    try { localStorage.setItem(themeKey, next) } catch { /* Visual preference still applies for this page. */ }
  }

  const [operation, setOperation] = useState<Operation>('directions')
  const [scenarios, setScenarios] = useState<Partial<Record<EditableOperation, Scenario>>>(() => ({ directions: preset('directions') }))
  const [drafts, setDrafts] = useState<Partial<Record<Operation, string>>>({})
  const [jsonMode, setJsonMode] = useState(false)
  const [config, setConfig] = useState<TileConfig | null>(null)
  const [activePoint, setActivePoint] = useState<number | null>(null)
  const [run, setRun] = useState<Run>()
  const [pending, setPending] = useState(false)
  const [fit, setFit] = useState(0)
  const [error, setError] = useState('')
  const [panel, setPanel] = useState<Panel>('result')
  const request = useRef<AbortController | null>(null)
  const health = useHealth()
  const advanced = jsonMode || operation === 'export'
  const scenario = operation === 'export' ? undefined : scenarios[operation]
  const draft = drafts[operation] ?? ''
  const result = useMemo(() => resultMap(run), [run])
  const area = useMemo(() => operation === 'export' ? exportBounds(draft) : [], [operation, draft])
  const markers = run || advanced || !scenario ? result.points : scenarioMarkers(operation, scenario)

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/config', { signal: controller.signal })
      .then((response) => { if (!response.ok) throw new Error('Konfigurasi tidak tersedia'); return response.json() })
      .then(setConfig)
      .catch(() => { if (!controller.signal.aborted) setConfig({ tileUrl: '', tileAttribution: '' }) })
    return () => { controller.abort(); request.current?.abort() }
  }, [])

  function resetResult() {
    request.current?.abort()
    request.current = null
    setPending(false)
    setRun(undefined)
    setError('')
    setPanel('result')
  }

  function select(next: Operation) {
    if (next === operation) return
    resetResult()
    setOperation(next)
    setActivePoint(null)
    setJsonMode(next === 'export')
    if (next === 'export') {
      if (drafts.export === undefined) setDrafts({ ...drafts, export: JSON.stringify(exportPreset, null, 2) })
    } else if (!scenarios[next]) {
      setScenarios({ ...scenarios, [next]: preset(next) })
    }
    setFit((value) => value + 1)
  }

  function update(change: Partial<Scenario>) {
    if (!scenario || operation === 'export') return
    resetResult()
    setScenarios({ ...scenarios, [operation]: { ...scenario, ...change } })
  }

  function loadExample(clear = false) {
    if (operation === 'export') {
      setDrafts({ ...drafts, export: JSON.stringify(exportPreset, null, 2) })
    } else {
      const example = preset(operation)
      if (advanced) setDrafts({ ...drafts, [operation]: JSON.stringify(payload(operation, example), null, 2) })
      else setScenarios({
        ...scenarios,
        [operation]: clear ? { ...example, points: [], vehicles: [], jobs: [] } : example,
      })
    }
    resetResult()
    setActivePoint(null)
    setFit((value) => value + 1)
  }

  function pick(coord: Coord) {
    if (!scenario || advanced) return
    const place = (item: ReturnType<typeof point>) => item.id !== activePoint ? item :
      { ...item, lon: coord[0].toFixed(6), lat: coord[1].toFixed(6) }
    if (operation === 'optimize') {
      const matchingVehicle = scenario.vehicles.some((item) => item.start.id === activePoint || item.end?.id === activePoint)
      const matchingJob = scenario.jobs.some((item) => item.location.id === activePoint)
      if (matchingVehicle || matchingJob) {
        update({
          vehicles: scenario.vehicles.map((item) => ({ ...item, start: place(item.start), end: item.end && place(item.end) })),
          jobs: scenario.jobs.map((item) => ({ ...item, location: place(item.location) })),
        })
      } else {
        const id = Math.max(0, ...scenario.jobs.map((item) => item.id)) + 1
        update({ jobs: [...scenario.jobs, job(id, coord)] })
      }
    } else {
      const matching = scenario.points.some((item) => item.id === activePoint)
      update({ points: matching ? scenario.points.map(place) : [...scenario.points, point(coord)] })
    }
    setActivePoint(null)
  }

  function editAsJson(next: boolean) {
    if (operation === 'export' || next === jsonMode || !scenario) return
    if (next && drafts[operation] === undefined) {
      let example = '{}'
      try { example = JSON.stringify(payload(operation, scenario), null, 2) }
      catch { /* An incomplete form can still be tested with a JSON draft. */ }
      setDrafts({ ...drafts, [operation]: example })
    }
    setJsonMode(next)
    setActivePoint(null)
    resetResult()
    setFit((value) => value + 1)
  }

  async function execute(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    let body = draft
    try {
      if (advanced) {
        const value: unknown = JSON.parse(draft)
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Payload harus berupa objek JSON.')
      } else if (scenario) {
        body = JSON.stringify(payload(operation, scenario), null, 2)
      }
    } catch (failure) {
      setError(failure instanceof SyntaxError ? 'Periksa sintaks JSON.' : (failure as Error).message)
      return
    }
    resetResult()
    setPending(true)
    const controller = new AbortController()
    request.current = controller
    const start = performance.now()
    let next: Run
    try {
      const response = await fetch(endpoint(operation), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        signal: controller.signal,
      })
      const raw = await response.text()
      next = { operation, request: body, status: response.status, elapsed: Math.round(performance.now() - start), response: raw }
    } catch {
      next = { operation, request: body, status: null, elapsed: Math.round(performance.now() - start), response: 'Proxy frontend tidak dapat dihubungi.' }
    }
    if (request.current !== controller) return
    request.current = null
    setPending(false)
    setRun(next)
    setFit((value) => value + 1)
  }

  const mapInstruction = operation === 'export' ? 'Batas bbox dan pratinjau jaringan jalan.' :
    advanced ? 'Peta menampilkan hasil dari request JSON.' :
    activePoint !== null ? 'Klik peta untuk mengisi koordinat yang dipilih.' :
    operation === 'optimize' ? 'Klik peta untuk menambah job.' : 'Klik peta untuk menambah titik.'

  const BrandName = showDocs ? 'span' : 'h1'

  return <>
    <header className="topbar">
      <div className="topbar-inner">
        <div className="brand"><span className="brand-icon" aria-hidden="true">↗</span><BrandName className="brand-name">ORS <span>&amp;</span> VROOM</BrandName></div>
        <nav className="app-nav" aria-label="Navigasi utama">
          <a href="/" aria-current={!showDocs ? 'page' : undefined} onClick={(event) => navigate(event, '/')}>Pengujian</a>
          <a href={documentationPath} aria-current={showDocs ? 'page' : undefined}
            onClick={(event) => navigate(event, documentationPath)}>Dokumentasi</a>
        </nav>
        <div className="topbar-actions">
          <HealthPanel health={health} />
          <button type="button" className="theme-toggle" onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
            title={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}>
            <span aria-hidden="true">{theme === 'dark' ? '☀' : '☾'}</span>
            <span className="theme-label" aria-hidden="true">{theme === 'dark' ? 'Terang' : 'Gelap'}</span>
          </button>
        </div>
      </div>
    </header>
    {showDocs ? <Documentation /> : <main>
      <nav className="operations" aria-label="Fitur">
        {(Object.keys(operations) as Operation[]).map((item) => <button type="button" key={item}
          aria-current={item === operation ? 'page' : undefined} onClick={() => select(item)}>{operations[item]}</button>)}
      </nav>
      <div className="workspace">
        <section className="surface scenario">
          <div className="scenario-heading"><div><h2>{operations[operation]}</h2><p className="muted">Profil form: driving-car</p></div>
            <button type="button" className="compact" onClick={() => loadExample()}>Preset Jakarta</button></div>
          {operation !== 'export' && <div className="scenario-tabs" aria-label="Mode input">
            <button type="button" aria-pressed={!advanced} onClick={() => editAsJson(false)}>Form</button>
            <button type="button" aria-pressed={advanced} onClick={() => editAsJson(true)}>JSON</button>
          </div>}
          <form onSubmit={execute} noValidate>
            <div className="scenario-fields">
              {advanced ? <JsonEditor value={draft} onChange={(value) => {
                setDrafts({ ...drafts, [operation]: value })
                resetResult()
              }} /> : scenario && <ScenarioForm operation={operation} scenario={scenario}
                update={update} activePoint={activePoint} pick={(id) => setActivePoint(activePoint === id ? null : id)} />}
            </div>
            {error && <p className="banner error form-error" role="alert">{error}</p>}
            <div className="scenario-footer">
              {!advanced && <button type="button" className="text-button" onClick={() => loadExample(true)}>Kosongkan</button>}
              {pending && <button type="button" onClick={resetResult}>Batalkan</button>}
              <button type="submit" className="primary" disabled={pending}>{pending ? 'Menghitung…' : 'Jalankan'}</button>
            </div>
          </form>
        </section>
        <MapWorkspace points={markers} lines={result.lines} polygons={operation === 'export' ? area : result.polygons}
          network={result.network} fit={fit}
          config={config} onPick={pick} instruction={mapInstruction} onFit={() => setFit((value) => value + 1)} />
      </div>
      <Inspector key={run ? operation + ':completed' : operation} run={run} pending={pending} panel={panel} setPanel={setPanel} />
    </main>}
  </>
}

const root = document.getElementById('root')
if (root) createRoot(root).render(<App />)
