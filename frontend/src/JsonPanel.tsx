import { useMemo, useState, type ReactNode } from 'react'

type Json = null | boolean | number | string | Json[] | { [key: string]: Json }
const pageSize = 100
const previewLimit = 150_000

function parse(body: string): Json | undefined {
  try { return JSON.parse(body) as Json }
  catch { return undefined }
}

function HighlightedJson({ text }: { text: string }) {
  const prefix = text.slice(0, 24_000)
  const pieces: ReactNode[] = []
  let offset = 0
  for (const match of prefix.matchAll(/"(?:\\.|[^"\\])*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|\b(?:true|false|null)\b/g)) {
    const token = match[0]
    const start = match.index
    const end = start + token.length
    const kind = token.startsWith('"') ? (prefix[end] === ':' ? 'key' : 'string') :
      /^-?\d/.test(token) ? 'number' : 'literal'
    pieces.push(prefix.slice(offset, start), <span key={start} className={'json-' + kind}>{token}</span>)
    offset = end
  }
  pieces.push(text.slice(offset))
  return <>{pieces}</>
}

function JsonNode({ label, value, root = false }: { label?: string; value: Json; root?: boolean }) {
  const [open, setOpen] = useState(root)
  const [visible, setVisible] = useState(pageSize)
  const key = label === undefined ? null : <><span className="json-key">{label}</span><span className="json-punctuation">: </span></>

  if (value === null || typeof value !== 'object') {
    const raw = JSON.stringify(value)
    const display = raw.length > 400 ? raw.slice(0, 399) + '…"' : raw
    return <li className="json-value">{key}<span className={'json-' + (value === null ? 'literal' : typeof value)}>{display}</span></li>
  }
  const array = Array.isArray(value)
  const count = array ? value.length : Object.keys(value).length
  const entries = !open ? [] : array
    ? value.slice(0, visible).map((item, index) => [String(index), item] as const)
    : Object.keys(value).slice(0, visible).map((name) => [name, value[name]] as const)
  return <li>
    <details className="json-node" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{key}<span className="json-punctuation">{array ? '[ ]' : '{ }'}</span>
        <span className="json-count">{count} {array ? 'item' : 'properti'}</span>
      </summary>
      {open && count > 0 && <ul>
        {entries.map(([name, item]) => <JsonNode key={name} label={array ? name : JSON.stringify(name)} value={item} />)}
        {count > visible && <li className="json-more">
          <button type="button" className="compact" onClick={() => setVisible(visible + pageSize)}>
            Tampilkan {Math.min(pageSize, count - visible)} lagi
          </button>
        </li>}
      </ul>}
    </details>
  </li>
}

export function CopyButton({ text, label, onError }: { text: string; label: string; onError?: () => void }) {
  const [feedback, setFeedback] = useState<{ text: string; message: string }>()
  return <div className="copy-control">
    <button type="button" className="compact" disabled={!text.length} onClick={async () => {
      try {
        await navigator.clipboard.writeText(text)
        setFeedback({ text, message: 'Disalin' })
      } catch {
        onError?.()
        setFeedback({ text, message: 'Salin secara manual' })
      }
    }}>{label}</button>
    <span className="copy-feedback" role="status">{feedback?.text === text ? feedback.message : ''}</span>
  </div>
}

export function JsonPanel({ body, label, actions }: { body: string; label: string; actions?: ReactNode }) {
  const parsed = useMemo(() => parse(body), [body])
  const formatted = useMemo(() => parsed === undefined ? body : JSON.stringify(parsed, null, 2), [body, parsed])
  const [view, setView] = useState<'tree' | 'text'>('tree')
  const tree = parsed !== undefined && view === 'tree'
  return <div className="json-panel">
    <div className="json-toolbar">
      {parsed !== undefined && <div className="segmented" aria-label="Tampilan JSON">
        <button type="button" aria-pressed={tree} onClick={() => setView('tree')}>Struktur</button>
        <button type="button" aria-pressed={!tree} onClick={() => setView('text')}>Teks</button>
      </div>}
      <div className="json-actions">
        <CopyButton text={formatted} label={label} onError={() => setView('text')} />
        {actions}
      </div>
    </div>
    {tree
      ? <div className="json-content" tabIndex={0} aria-label="Struktur JSON">
        <ul className="json-tree"><JsonNode value={parsed} root /></ul>
      </div>
      : <div className="json-content">
        {formatted.length > previewLimit && <p className="json-limit">Pratinjau menampilkan {previewLimit.toLocaleString('id-ID')} karakter pertama. Tombol salin menyalin seluruh isi.</p>}
        <pre tabIndex={0}>{parsed === undefined ? formatted.slice(0, previewLimit) || 'Body kosong.' : <HighlightedJson text={formatted.slice(0, previewLimit)} />}</pre>
      </div>}
  </div>
}

export function JsonEditor({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [error, setError] = useState('')
  return <div className="json-panel json-editor">
    <div className="json-toolbar">
      <label htmlFor="payload-json">Payload JSON</label>
      <div className="json-actions">
        <button type="button" className="compact" onClick={() => {
          const parsed = parse(value)
          if (parsed === undefined) { setError('Periksa sintaks JSON.'); return }
          setError('')
          onChange(JSON.stringify(parsed, null, 2))
        }}>Format</button>
        <CopyButton text={value} label="Salin payload" />
      </div>
    </div>
    <textarea id="payload-json" value={value} spellCheck={false} autoCapitalize="off" autoCorrect="off" onChange={(event) => {
      setError('')
      onChange(event.target.value)
    }} />
    {error && <p className="json-limit" role="alert">{error}</p>}
  </div>
}
