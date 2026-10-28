# Dokumentasi API — Stack ORS + VROOM

Dokumentasi API untuk deployment self-hosted ORS (openrouteservice) dan VROOM di repositori ini. Semua endpoint diverifikasi aktif pada 28-10-2026 terhadap stack lokal.

- **Lingkup peta**: pulau Jawa (`java-latest.osm.pbf`); bounds graph ≈ 104.6–119.4°E, −8.7–0.9°. Koordinat di luar area ini akan gagal snapping.
- **Profil routing yang tersedia**: hanya `driving-car`. Profil lain (`driving-hgv`, `cycling-*`, `foot-*`) dimap di konfigurasi VROOM tetapi **tidak aktif** di ORS — request akan gagal.
- **Autentikasi**: tidak ada. Kedua API terbuka pada port host; batasi akses di firewall/network.
- **Format koordinat**: `[longitude, latitude]` (bukan lat,lon), kecuali dinyatakan lain.
- Referensi upstream: [ORS API docs](https://giscience.github.io/openrouteservice/api-reference/endpoints/) · [VROOM API docs](https://github.com/VROOM-Project/vroom/blob/master/docs/API.md)

---

## 1. VROOM API — Optimasi Rute Kendaraan

Base URL: `http://localhost:3000`

Wrapper `vroom-express` di depan solver VROOM; memakai ORS sebagai backend matriks jarak/waktu.

### `POST /`

Menghitung solusi Vehicle Routing Problem (VRP).

**Header**: `Content-Type: application/json`

**Body** (field utama — semua opsional kecuali `vehicles` dan `jobs`/`shipments` minimal satu):

| Field | Tipe | Keterangan |
|---|---|---|
| `vehicles` | array | **Wajib.** Daftar kendaraan. Field per objek: `id` (uint, wajib), `profile` (string — **wajib `"driving-car"`**, lihat catatan di bawah), `start`/`end`/`start_index`/`end_index` (koordinat atau indeks), `capacity`/`amount` (array kapasitas), `skills` (array), `time_window` `[start,end]`, `breaks`, `speed_factor`, `costs` |
| `jobs` | array | Titik layanan tunggal. Field per objek: `id` (uint, wajib), `location` atau `location_index`, `service` (detik, waktu layanan), `amount`/`delivery`/`pickup` (array kapasitas), `skills`, `priority` (0–100), `time_windows` |
| `shipments` | array | Pasangan pickup→delivery pada kendaraan yang sama. Field per objek: `pickup` dan `delivery` (masing-masing `id`, `location`, `service`, `time_windows`), `amount`, `skills`, `priority` |
| `matrices` | object | Opsional — matriks `durations`/`distances`/`costs` kustom per profil untuk melewati pemanggilan ORS |
| `geometry` | bool | Minta geometri rute (polyline) di respons — default `false` sesuai `vroom-conf/config.yml` |

> **PENTING — field `profile`**: default VROOM adalah `"car"`, yang **tidak valid** untuk router ORS dan mengembalikan `{"code":2,"error":"Invalid profile: car."}`. Selalu set `"profile": "driving-car"` pada setiap vehicle.

**Contoh request** (terverifikasi):

```bash
curl -s -X POST http://localhost:3000/ \
  -H 'Content-Type: application/json' \
  -d '{
    "vehicles": [{"id": 1, "profile": "driving-car", "start": [106.8272, -6.1754]}],
    "jobs": [
      {"id": 1, "location": [106.8131, -6.1352]},
      {"id": 2, "location": [106.8456, -6.2088]}
    ]
  }'
```

**Respons sukses** (`code: 0`):

```json
{
  "code": 0,
  "summary": {"cost": 1767, "routes": 1, "unassigned": 0, "duration": 1767},
  "unassigned": [],
  "routes": [
    {
      "vehicle": 1, "cost": 1767, "duration": 1767,
      "steps": [
        {"type": "start", "location": [106.8272, -6.1754], "arrival": 0},
        {"type": "job", "id": 1, "location": [106.8131, -6.1352], "arrival": 641},
        {"type": "job", "id": 2, "location": [106.8456, -6.2088], "arrival": 1767},
        {"type": "end", "location": [106.8456, -6.2088], "arrival": 1767}
      ]
    }
  ]
}
```

- `cost`/`duration` dalam detik (berasal dari matriks ORS). `arrival` adalah detik kumulatif dari awal rute.
- `unassigned` berisi job yang tidak bisa dijadwalkan (melanggar skills/kapasitas/time window).

**Respons error**:

```json
{"code": 2, "error": "Invalid profile: car."}
{"code": 2, "error": "Too many locations."}
```

| Kode | Makna umum |
|---|---|
| `0` | Sukses (cek `summary.unassigned` untuk job yang tidak tertangani) |
| `1` | Error internal solver |
| `2` | Input tidak valid (profil salah, melebihi limit, JSON malformed) |
| `3` | Error routing backend (ORS tidak tersedia / koordinat di luar peta) |

**Limit aktif** (dari `vroom-conf/config.yml`):

| Limit | Nilai |
|---|---|
| Ukuran request maksimum | `1mb` |
| `maxlocations` (job + shipment location) | `1000` |
| `maxvehicles` | `200` |
| Timeout solver | `300000` ms (5 menit) |
| `threads` / `explore` | `4` / `5` |
| Geometri di respons | `false` (tambahkan `"geometry": true` di request untuk mengaktifkan) |

### `GET /health`

Health check. Mengembalikan HTTP 200 (body kosong). Dipakai untuk readiness/liveness probe.

---

## 2. ORS API — Routing & Geospasial

Base URL: `http://localhost:8080/ors/v2`

Semua endpoint di bawah ini diverifikasi merespons `200` pada profil `driving-car`.

### `GET /health`

```json
{"status": "ready"}
```

`status: ready` berarti graph sudah termuat dan API melayani request. Selama graph build (~12–18 menit saat cold start) endpoint ini tidak ready.

### `GET /status`

Metadata instance: daftar bahasa instruksi, versi engine, info profil & graph (tanggal build, jumlah OSM). Berguna untuk diagnosa versi graph yang sedang dimuat.

### `POST /directions/driving-car`

Menghitung rute antara dua atau lebih titik.

```bash
curl -s -X POST http://localhost:8080/ors/v2/directions/driving-car \
  -H 'Content-Type: application/json' \
  -d '{"coordinates": [[106.8272, -6.1754], [106.8131, -6.1352]]}'
```

| Parameter body utama | Tipe | Default | Keterangan |
|---|---|---|---|
| `coordinates` | `[[lon,lat],…]` | wajib | 2–50 titik (`maximum_waypoints: 50`) |
| `preference` | string | `recommended` | `fastest` \| `shortest` \| `recommended` |
| `instructions` | bool | `true` | Langkah navigasi per segmen |
| `geometry` | bool | `true` | Polyline rute di respons |
| `language` | string | `en` | Kode bahasa instruksi (tersedia: `id`/`id-id` untuk Indonesia) |
| `units` | string | `m` | `m` \| `km` \| `mi` |
| `format` | string | `json` | `json` \| `gpx` \| `geojson` |
| `alternative_routes` | object | — | `{"target_count": N, "weight_factor": f, "share_factor": f}` |
| `options.avoid_polygons` | GeoJSON | — | Poligon yang dihindari |
| `radiuses` | array | `-1` | Radius snapping per titik dalam meter (maks `400`) |
| `maximum_speed` | number | — | Batas kecepatan kendaraan (km/jam) |

**Respons** (ringkas): `routes[0].summary.distance` (meter), `.duration` (detik), `segments[].steps[]` (instruksi dengan `name` jalan), `bbox`, `geometry` (polyline encoded).

### `POST /matrix/driving-car`

Matriks jarak/waktu antar banyak lokasi — backend yang dipakai VROOM.

```bash
curl -s -X POST http://localhost:8080/ors/v2/matrix/driving-car \
  -H 'Content-Type: application/json' \
  -d '{
    "locations": [[106.8272, -6.1754], [106.8131, -6.1352], [106.8456, -6.2088]],
    "metrics": ["distance", "duration"]
  }'
```

| Parameter | Keterangan |
|---|---|
| `locations` | Wajib. Array koordinat `[lon,lat]` |
| `sources` / `destinations` | Indeks subset (default: semua ke semua) |
| `metrics` | `["distance"]`, `["duration"]`, atau keduanya |
| `resolve_locations` | Sertakan nama jalan hasil snapping |
| `units` | `m` \| `km` \| `mi` (untuk `distance`) |

**Respons**: `durations[][]` dan/atau `distances[][]` (matriks N×N; `null` jika tidak terjangkau).

### `POST /isochrones/driving-car`

Area jangkauan dari satu titik berdasarkan waktu atau jarak.

```bash
curl -s -X POST http://localhost:8080/ors/v2/isochrones/driving-car \
  -H 'Content-Type: application/json' \
  -d '{"locations": [[106.8272, -6.1754]], "range": [600, 1200]}'
```

| Parameter | Keterangan |
|---|---|
| `locations` | Array koordinat pusat (default upstream: maks 2 lokasi) |
| `range` | Array batas — detik (`range_type: time`, default) atau meter (`distance`) |
| `range_type` | `time` \| `distance` |
| `interval` | Membagi range menjadi beberapa poligon |
| `attributes` | `["area", "reachfactor", "total_pop"]` — statistik per poligon |
| `smoothing` | 0–100, tingkat penghalusan poligon |

**Respons**: GeoJSON FeatureCollection — satu Feature per range berisi poligon jangkauan.

### `POST /snap/driving-car`

Snapping koordinat ke jalan terdekat (untuk validasi/normalisasi titik).

```bash
curl -s -X POST http://localhost:8080/ors/v2/snap/driving-car \
  -H 'Content-Type: application/json' \
  -d '{"locations": [[106.8272, -6.1754]]}'
```

**Respons**: `locations[]` berisi `location` (koordinat hasil snap), `name` (nama jalan), `snapped_distance` (meter). Radius snapping maksimum `400` m.

### `POST /export/driving-car`

Mengekspor struktur graph dalam bounding box (nodes/edges beserta atribut jalan). Berguna untuk debugging/analisis jaringan.

```bash
curl -s -X POST http://localhost:8080/ors/v2/export/driving-car \
  -H 'Content-Type: application/json' \
  -d '{"bbox": [[106.82, -6.18], [106.83, -6.17]], "id": "area-jakarta"}'
```

### Endpoint yang tidak tersedia

`/ors/v2/centrality/...` merespons `404` — tidak diaktifkan. Endpoint match (map-matching GTFS) dan profil selain `driving-car` juga tidak tersedia pada instance ini.

---

## 3. Limit Service ORS (aktif)

Dikonfigurasi di `ors-docker/config/ors-config.yml` (`ors.engine.profile_default.service`):

| Limit | Nilai |
|---|---|
| `maximum_waypoints` | `50` |
| `maximum_snapping_radius` | `400` m |
| `maximum_distance` / `maximum_distance_dynamic_weights` / `maximum_distance_avoid_areas` / `maximum_distance_alternative_routes` / `maximum_distance_round_trip_routes` | `1.000.000` m |
| `maximum_visited_nodes` | `1.000.000` |
| `allow_custom_models` | `true` (query `options.custom_model` diterima) |

## 4. Format Error ORS

```json
{
  "error": {"code": 2004, "message": "..."},
  "info": {"engine": {"version": "9.7.0", "build_date": "..."}, "timestamp": ...}
}
```

Kode error umum: `2003` (parameter tidak valid), `2004` (parameter hilang/nilai salah), `2010` (titik tidak ditemukan dalam radius snapping — biasanya koordinat di luar pulau Jawa), `2099` (error internal).

## 5. Catatan Integrasi

- Konsumen utama yang teramati (`vroom-conf/access.log`) adalah aplikasi PHP via `GuzzleHttp/7` — untuk Guzzle, pastikan payload menyertakan `"profile": "driving-car"` per vehicle.
- Selama graph build ulang (~12–18 menit), ORS tidak melayani request dan VROOM membalas `500`/error `code:3` — jadwalkan rebuild di luar jam layanan.
- Timeout sisi klien disarankan ≥ timeout VROOM (`300 s`) untuk job VRP besar; request routing ORS biasa selesai dalam hitungan ms–detik.
