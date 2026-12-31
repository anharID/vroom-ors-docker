import { createServer } from 'node:http'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { resolve, sep, extname } from 'node:path'
import { fileURLToPath } from 'node:url'

const dist = fileURLToPath(new URL('./dist', import.meta.url))
const appEnv = process.env.APP_ENV || 'local'
if (appEnv !== 'local' && appEnv !== 'prod') throw new Error('APP_ENV harus local atau prod.')
const backendSelectionEnabled = appEnv === 'local'
function routesFor(ors, vroom) {
  const routes = new Map([
    ['/api/ors/health', { method: 'GET', url: ors + '/health' }],
    ['/api/ors/status', { method: 'GET', url: ors + '/status' }],
    ['/api/vroom/health', { method: 'GET', url: vroom + '/health' }],
    ['/api/vroom/optimize', { method: 'POST', url: vroom + '/', timeout: 330_000 }],
  ])
  for (const operation of ['directions', 'matrix', 'isochrones', 'snap', 'export']) {
    const suffix = { directions: '/geojson', snap: '/json' }[operation] ?? ''
    routes.set('/api/ors/' + operation, {
      method: 'POST',
      url: ors + '/' + operation + '/driving-car' + suffix,
      timeout: 120_000,
    })
  }
  return routes
}

function remoteBase(value) {
  try {
    const url = new URL(value)
    if ((url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password && !url.search && !url.hash) {
      return url.origin + url.pathname.replace(/\/+$/, '')
    }
  } catch {
    // The remote backend is optional.
  }
  return null
}

const localRoutes = routesFor(
  (process.env.ORS_URL ?? 'http://127.0.0.1:8080/ors/v2').replace(/\/+$/, ''),
  (process.env.VROOM_URL ?? 'http://127.0.0.1:3000').replace(/\/+$/, ''),
)
const remoteOrs = remoteBase(process.env.ORS_REMOTE_URL)
const remoteVroom = remoteBase(process.env.VROOM_REMOTE_URL)
const remoteRoutes = remoteOrs && remoteVroom ? routesFor(remoteOrs, remoteVroom) : null
const remoteRequested = Boolean(process.env.ORS_REMOTE_URL || process.env.VROOM_REMOTE_URL)
const defaultBackend = appEnv === 'prod' && remoteRequested ? 'server' : 'local'
if (!remoteRoutes && remoteRequested) {
  console.warn('Backend Server dinonaktifkan. Isi ORS_REMOTE_URL dan VROOM_REMOTE_URL dengan URL dasar HTTP(S) yang valid.')
}

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
}

function json(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  response.end(JSON.stringify(value))
}

async function handle(request, response) {
  response.setHeader('X-Content-Type-Options', 'nosniff')
  const parsed = new URL(request.url, 'http://localhost')
  const path = parsed.pathname
  if (path === '/api/config' && request.method === 'GET') {
    response.setHeader('Cache-Control', 'no-store')
    return json(response, 200, {
      remoteEnabled: Boolean(remoteRoutes),
      backendSelectionEnabled,
      defaultBackend,
      tileUrl: process.env.TILE_URL === 'none' ? '' : process.env.TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      tileAttribution: process.env.TILE_ATTRIBUTION || '© OpenStreetMap contributors',
    })
  }
  if (path.startsWith('/api/')) {
    response.setHeader('Cache-Control', 'no-store')
    const backends = parsed.searchParams.getAll('backend')
    const backend = backends[0] ?? defaultBackend
    if (backends.length > 1 || (backend !== 'local' && backend !== 'server')) {
      return json(response, 400, { error: 'Pilihan backend tidak valid.' })
    }
    if (!backendSelectionEnabled && backend !== defaultBackend) {
      return json(response, 403, { error: 'Backend dikunci oleh konfigurasi prod.' })
    }
    const routes = backend === 'server' ? remoteRoutes : localRoutes
    if (!routes) return json(response, 503, { error: 'Backend Server belum dikonfigurasi.' })
    const target = routes.get(path)
    if (!target) return json(response, 404, { error: 'Endpoint tidak tersedia.' })
    if (request.method !== target.method) {
      response.setHeader('Allow', target.method)
      return json(response, 405, { error: 'Metode tidak didukung.' })
    }
    let body
    if (request.method === 'POST') {
      const origin = request.headers.origin
      if (origin && origin !== 'http://' + request.headers.host) {
        return json(response, 403, { error: 'Origin tidak diizinkan.' })
      }
      if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] ?? '')) {
        return json(response, 415, { error: 'Gunakan Content-Type application/json.' })
      }
      const limit = 1024 * 1024
      if (Number(request.headers['content-length']) > limit) {
        request.resume()
        return json(response, 413, { error: 'Payload melebihi 1 MB.' })
      }
      const chunks = []
      let size = 0
      for await (const chunk of request.iterator({ destroyOnReturn: false })) {
        size += chunk.length
        if (size > limit) {
          request.resume()
          return json(response, 413, { error: 'Payload melebihi 1 MB.' })
        }
        chunks.push(chunk)
      }
      body = Buffer.concat(chunks)
    }
    const timeout = AbortSignal.timeout(target.timeout ?? 5000)
    const client = new AbortController()
    const disconnect = () => client.abort()
    response.once('close', disconnect)
    try {
      const upstream = await fetch(target.url, {
        method: target.method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body,
        redirect: 'manual',
        signal: AbortSignal.any([timeout, client.signal]),
      })
      const contentType = upstream.headers.get('content-type') ?? 'text/plain; charset=utf-8'
      response.writeHead(upstream.status, {
        'Content-Type': /^(application\/(?:[\w.+-]*\+)?json|text\/plain)(?:\s*;|$)/i.test(contentType)
          ? contentType
          : 'text/plain; charset=utf-8',
      })
      if (upstream.body) await pipeline(Readable.fromWeb(upstream.body), response)
      else response.end()
    } catch {
      if (response.destroyed) return
      if (response.headersSent) return response.destroy()
      if (timeout.aborted) return json(response, 504, { error: 'Waktu tunggu layanan habis.' })
      return json(response, 502, { error: 'Layanan tidak dapat dihubungi.' })
    } finally {
      response.off('close', disconnect)
    }
    return
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.setHeader('Allow', 'GET, HEAD')
    return json(response, 405, { error: 'Metode tidak didukung.' })
  }
  const appPage = path === '/' || path === '/dokumentasi' || path === '/dokumentasi/'
  const file = resolve(dist, '.' + decodeURIComponent(appPage ? '/index.html' : path))
  if (!file.startsWith(dist + sep)) return json(response, 404, { error: 'Halaman tidak ditemukan.' })
  const info = await stat(file).catch(() => null)
  if (!info?.isFile()) return json(response, 404, { error: 'Halaman tidak ditemukan.' })
  response.writeHead(200, {
    'Content-Type': contentTypes[extname(file)] ?? 'application/octet-stream',
    'Content-Length': info.size,
    'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  })
  if (request.method === 'HEAD') response.end()
  else await pipeline(createReadStream(file), response)
}

const server = createServer((request, response) => {
  handle(request, response).catch((error) => {
    if (response.destroyed) return
    if (response.headersSent) return response.destroy()
    if (error instanceof URIError) return json(response, 400, { error: 'URL tidak valid.' })
    console.error(error)
    json(response, 500, { error: 'Terjadi kesalahan pada server frontend.' })
  })
})
server.listen(Number(process.env.PORT ?? 5173), process.env.HOST ?? '127.0.0.1', () => {
  console.log('ORS & VROOM frontend tersedia pada port ' + server.address().port)
})
