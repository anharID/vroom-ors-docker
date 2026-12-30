# Panduan Konfigurasi — Stack ORS + VROOM

Penjelasan setiap file konfigurasi di repositori ini: apa yang aktif, apa yang dikomentari, untuk apa jika diaktifkan, dan apa dampaknya. Ditujukan untuk pemula — dibaca berurutan dari atas ke bawah.

Dokumen terkait: [project_overview.md](../project_overview.md) · [api.md](api.md)

---

## Daftar isi

1. [Gambaran umum](#1-gambaran-umum)
2. [`docker-compose.yml`](#2-docker-composeyml)
3. [`ors-docker/config/ors-config.yml`](#3-ors-dockerconfigors-configyml)
4. [`vroom-conf/config.yml`](#4-vroom-confconfigyml)
5. [`vroom-conf/vroom-conf.yml`](#5-vroom-confvroom-confyml)
6. [`ors-docker/config/example-ors-config.yml` dan `.env`](#6-file-example)
7. [Referensi cepat: apa yang diubah untuk apa](#7-referensi-cepat)

---

## 1. Gambaran umum

Tiga lapis konfigurasi, dari luar ke dalam:

```
docker-compose.yml          → cara container dijalankan (port, volume, memori, network)
  └─ ors-config.yml         → perilaku ORS (peta, profil, batas request)
  └─ vroom-conf/config.yml  → perilaku VROOM (limit solver, koneksi ke ORS)
```

**Aturan presedensi**: environment variable di `docker-compose.yml` **mengalahkan** isi `ors-config.yml`. Kalau nilai diset di dua tempat, yang menang adalah env var compose.

---

## 2. `docker-compose.yml`

### 2.1 Bagian yang aktif

```yaml
services:
  ors-app:
    build:
      context: ./
      target: publish
    container_name: ors-app
    image: openrouteservice/openrouteservice:latest
    ports:
      - "8080:8082"
      - "9001:9001"
```

| Baris | Arti |
|---|---|
| `build:` | Instruksi build image dari Dockerfile lokal — **warisan template repo ORS resmi; tidak ada Dockerfile di repo ini**. Aktif secara deklarasi tetapi tidak pernah dipakai (compose memakai `image:`). `docker compose build` akan gagal. Aman dihapus/dikomentari. |
| `container_name` | Nama tetap container. Berguna untuk `docker logs ors-app`, `docker exec`, dan sebagai hostname di network internal. |
| `image` | Image yang dijalankan. `:latest` = apapun yang terbaru saat `pull`. Di mesin ini tertarik v9.7.0. |
| `ports` | `host:container`. ORS listen di 8082 internal → diakses sebagai `localhost:8080`. Port 9001 untuk monitoring (opsional). |

```yaml
    volumes:
      - ./ors-docker:/home/ors
```

| Baris | Arti |
|---|---|
| `./ors-docker:/home/ors` | Bind mount: folder `ors-docker` di Windows tampil sebagai `/home/ors` di dalam container. Semua state ORS (config, graph, log, cache, PBF) hidup di sini — data tetap ada walau container dihapus. |

```yaml
    environment:
      REBUILD_GRAPHS: False
      CONTAINER_LOG_LEVEL: INFO
      XMS: 1g
      XMX: 4g
      ADDITIONAL_JAVA_OPTS: ""
```

| Variabel | Arti | Kapan diubah |
|---|---|---|
| `REBUILD_GRAPHS` | `True` = paksa ORS membangun ulang graph saat start, walau graph lama ada | Setelah mengganti file PBF. **Jangan lupa kembalikan ke `False`** setelahnya, atau setiap restart memicu build 15+ menit |
| `CONTAINER_LOG_LEVEL` | Verbositas log entrypoint container | Set `DEBUG` saat troubleshooting startup |
| `XMS` / `XMX` | Heap awal/maksimum Java | Aturan praktis: `ukuran PBF × jumlah profil × 2`. Peta Jawa + 1 profil → `4g` cukup (terbukti 3,95 GB terpakai saat build). Indonesia full → `8g+` |
| `ADDITIONAL_JAVA_OPTS` | Flag JVM tambahan (mis. `-XX:+UseG1GC`) | Hanya untuk tuning lanjutan |

```yaml
    networks:
      - ors-network
```

### 2.2 Bagian yang dikomentari — `ors-app`

```yaml
#user: "1000:1000"
```

- **Untuk apa**: menjalankan proses container sebagai user UID 1000, bukan root.
- **Kapan diaktifkan**: di server Linux produksi — keamanan lebih baik dan file yang ditulis ke bind mount dimiliki user biasa (mudah diedit dari host).
- **Dampak jika diaktifkan**: harus `chown -R 1000:1000 ors-docker` dulu di Linux, kalau tidak ORS gagal menulis graph/log. Di Windows/Docker Desktop umumnya tidak perlu.

```yaml
#- ./graphs:/home/ors/graphs
#- ./elevation_cache:/home/ors/elevation_cache
#- ./config:/home/ors/config
#- ./logs:/home/ors/logs
#- ./files:/home/ors/files
```

- **Untuk apa**: mount tiap subfolder secara terpisah, menggantikan satu mount besar `./ors-docker`.
- **Kapan dipakai**: kalau Anda ingin folder-graph berada di disk/partisi berbeda (mis. graph di SSD cepat, PBF di HDD).
- **Dampak**: jangan aktifkan bersamaan dengan `./ors-docker:/home/ors` — konflik mount. Pilih salah satu pola.

```yaml
#ORS_CONFIG_LOCATION: /home/ors/config/my-ors-config.yml
```

- **Untuk apa**: memberi tahu ORS memakai file konfigurasi dengan nama berbeda di folder `config/`.
- **Kapan dipakai**: menyimpan beberapa konfigurasi berdampingan (mis. `ors-config-jawa.yml`, `ors-config-indonesia.yml`) dan berganti-ganti tanpa rename file.
- **Dampak**: kalau path-nya salah/typo, ORS bisa jatuh ke konfigurasi default — selalu cek log startup untuk baris `Configuration file found at: ...` untuk memastikan file yang benar termuat.

```yaml
#ors.engine.profile_default.build.source_file: /home/ors/files/example-heidelberg.test.pbf
#ors.engine.profile_default.graph_path: /home/ors/graphs
#ors.engine.elevation.cache_path: /home/ors/elevation_cache
#ors.engine.profiles.car.enabled: true
#logging.level.org.heigit: INFO
```

- **Untuk apa**: mengatur konfigurasi ORS murni lewat env var, tanpa file YAML — konsep "file-less configuration". Setiap key env var dipetakan ke struktur YAML (`ors.engine.profiles.car.enabled` ↔ `ors.engine.profiles.car.enabled`).
- **Kapan dipakai**: deployment otomatis (CI/CD, orchestrator) di mana mengelola env var lebih mudah daripada file.
- **Dampak penting**: **env var mengalahkan YAML**. Kalau suatu key diset di sini DAN di `ors-config.yml`, nilai env var yang menang — sumber kebingungan klasik saat "sudah edit YAML kok tidak berubah".

```yaml
#env_file: ors-config.env
```

- **Untuk apa**: memuat semua env var dari file `ors-config.env` di root repo, alih-alih menuliskannya satu per satu di `environment:`.
- **Kapan dipakai**: jumlah variabel banyak; file `example-ors-config.env` sudah disediakan sebagai template (tinggal salin & uncomment yang perlu).
- **Dampak**: nilai di `environment:` tetap mengalahkan isi `env_file` kalau keduanya menyetel key yang sama.

```yaml
#healthcheck:
#  test: wget --no-verbose --tries=1 --spider http://localhost:8082/ors/v2/health || exit 1
#  start_period: 1m
#  interval: 10s
#  timeout: 2s
#  retries: 3
```

- **Untuk apa**: Docker berkala memanggil `/ors/v2/health`; status `healthy`/`unhealthy` muncul di `docker ps` dan bisa dipakai `depends_on: condition: service_healthy`.
- **Kapan diaktifkan**: produksi — untuk monitoring dan agar service lain menunggu ORS benar-benar siap.
- **Dampak yang WAJIB dipahami**: ORS hanya `healthy` **setelah graph selesai dimuat/dibangun**. Selama build 15+ menit, container tampil `unhealthy` — itu normal, bukan error. `start_period: 1m` terlalu pendek untuk cold build; jika dipakai bersama auto-restart-on-unhealthy (mis. oleh orchestrator), container bisa mati-dihidupkan terus — gunakan `start_period` besar atau jangan auto-restart saat build.

```yaml
#volumes:
#    graphs:
#    elevation_cache:
#    config:
#    logs:
#    files:
```

- **Untuk apa**: beralih dari bind mount (folder Windows) ke **Docker managed volume** (disimpan Docker di tempat tersembunyi).
- **Kapan dipakai**: tidak perlu mengedit file dari host; performa I/O sedikit lebih baik di Linux.
- **Dampak**: file config/graph/log **tidak lagi terlihat** di `D:\ors` — Anda kehilangan kemudahan edit `ors-config.yml` langsung dari Windows. Tidak disarankan untuk setup Anda.

### 2.3 Service `vroom`

```yaml
  vroom:
    container_name: vroom-server
    image: ghcr.io/vroom-project/vroom-docker:latest
    ports:
      - "3000:3000"
    volumes:
      - ./vroom-conf:/conf
    environment:
      - VROOM_ROUTER=ors
    depends_on:
      - ors-app
    restart: always
```

| Baris | Arti |
|---|---|
| `VROOM_ROUTER=ors` | Memilih backend routing: `ors` (bukan `osrm`/`valhalla`). Mengubah ini tanpa menyiapkan router lain = semua request VROOM gagal. |
| `depends_on` | Urutan start saja — **bukan menunggu ORS siap**. Versi dengan jaminan kesiapan: `depends_on: { ors-app: { condition: service_healthy } }` (butuh healthcheck aktif di ors-app). |
| `restart: always` | Bangkit otomatis setelah crash/reboot. Perhatikan `ors-app` tidak punya — inkonsistensi; `restart: unless-stopped` lebih aman untuk keduanya. |
| `./vroom-conf:/conf` | VROOM membaca `/conf/config.yml` → file `vroom-conf/config.yml` Anda. File lain di folder itu (termasuk `vroom-conf.yml`) tidak dibaca. |

---

## 3. `ors-docker/config/ors-config.yml`

### 3.1 Bagian aktif (baris 5–24)

```yaml
ors:
  engine:
    profile_default:
      build:
        source_file: /home/ors/java-latest.osm.pbf
      service:
        maximum_distance: 1000000
        maximum_distance_dynamic_weights: 1000000
        maximum_distance_avoid_areas: 1000000
        maximum_waypoints: 50
        maximum_snapping_radius: 400
        maximum_distance_alternative_routes: 1000000
        maximum_distance_round_trip_routes: 1000000
        maximum_visited_nodes: 1000000
        force_turn_costs: false
        allow_custom_models: true
    profiles:
      driving-car:
        enabled: true
```

| Key | Arti | Catatan |
|---|---|---|
| `profile_default` | Template default untuk **semua** profil; bisa ditimpa per-profil di `profiles.<nama>` | Mengubah di sini berlaku ke semua profil aktif |
| `build.source_file` | File peta OSM untuk graph build | Path di dalam container (`/home/ors` = `ors-docker/`) |
| `service.maximum_distance` | Rute maksimum yang boleh dihitung | 1.000.000 m = 1.000 km (Jakarta–Surabaya ~800 km) |
| `maximum_distance_dynamic_weights` | Jarak maks untuk weighting non-standar (traffic/custom model) | Sama, 1.000 km |
| `maximum_distance_avoid_areas` | Jarak maks saat request menyertakan poligon penghindaran | Sama |
| `maximum_waypoints` | Maks titik koordinat per request directions | `50` |
| `maximum_snapping_radius` | Radius maks penempelan koordinat ke jalan | `400` m — request dengan titik >400 m dari jaringan jalan Jawa → error |
| `maximum_distance_alternative_routes` | Jarak maks untuk rute alternatif | Sama, 1.000 km |
| `maximum_distance_round_trip_routes` | Jarak maks untuk round-trip | Sama |
| `maximum_visited_nodes` | Batas node graf yang boleh dieksplorasi algoritma per request | Pagar CPU — nilai besar = request mahal diperbolehkan |
| `force_turn_costs` | Paksa hitung biaya belokan untuk semua weighting | `false` = perilaku normal |
| `allow_custom_models` | Izinkan parameter `custom_model` di request untuk mengubah aturan routing on-the-fly | `true` = fleksibel; risiko: klien bisa mengirim model berat |
| `profiles.driving-car.enabled` | Satu-satunya profil yang dibangun | Setiap profil tambahan = waktu build + RAM bertambah linear |

### 3.2 Blok komentar — `server:` dan `spring:`

```yaml
#server:
#  port: 8082
#  error:
#    whitelabel:
#      enabled: false
#  servlet:
#    context-path: /ors
#  tomcat:
#    keep-alive-timeout: 30000
#spring:
#  profiles:
#    active: default
#  mvc:
#    servlet:
#      path: /
```

| Setting | Untuk apa | Dampak jika diaktifkan |
|---|---|---|
| `server.port` | Mengubah port internal ORS (default 8082) | Harus sinkron dengan `ports:` di compose DAN `routingServers.ors.*.port` di VROOM — tiga tempat sekaligus, rawan salah. Tidak perlu diubah |
| `error.whitelabel.enabled` | `false` = halaman error default Spring dimatikan → respons error tetap JSON API | Disarankan `false` untuk API; biarkan default |
| `servlet.context-path` | Prefix URL API (default `/ors` → `/ors/v2/...`) | **Jangan diubah** — VROOM hardcode path `ors-app/ors/v2` di `routingServers` |
| `tomcat.keep-alive-timeout` | Timeout koneksi HTTP idle (30 detik) | Naikkan kalau proxy/load balancer di depan ORS bermasalah dengan koneksi reuse |
| `spring.profiles.active` | Profil Spring Boot internal | Jarang perlu disentuh untuk deployment self-hosted |

### 3.3 Blok komentar — `springdoc:` (Swagger UI)

```yaml
#springdoc:
#  swagger-ui:
#    enabled: true
#    path: /swagger-ui
#    tryItOutEnabled: true
#  api-docs:
#    path: /v2/api-docs
#  pathsToMatch: /v2/**
```

- **Untuk apa**: dokumentasi API interaktif bawaan ORS di `http://localhost:8080/ors/swagger-ui` — bisa "try it out" langsung dari browser.
- **Kapan diaktifkan**: development — sangat berguna untuk mempelajari parameter endpoint tanpa membaca docs.
- **Dampak**: memaparkan API spec ke siapa pun yang bisa mengakses port 8080. **Matikan di produksi** (atau batasi akses). Overhead performa kecil, risiko utamanya informasi exposure.

### 3.4 Blok komentar — `logging:`

```yaml
#logging:
#  file:
#    name: ./logs/ors.log
#  pattern:
#    console: "..."
#    file: "..."
#  level:
#    root: WARN
#    org.heigit: INFO
```

| Setting | Untuk apa | Dampak |
|---|---|---|
| `logging.file.name` | Menulis log ke file (default sudah `./logs/ors.log`) | Sudah aktif secara default di image; tidak perlu diset |
| `pattern.console/file` | Format baris log (timestamp, level, class) | Kosmetik; ubah kalau log di-parse tool eksternal |
| `level.root` / `level.org.heigit` | Filter verbositas | `org.heigit: DEBUG` berguna untuk troubleshooting routing aneh — tapi log membengkak cepat pada instance sibuk |

### 3.5 Blok komentar — `ors.cors:`

```yaml
#ors:
#  cors:
#    allowed_origins: "*"
#    allowed_headers: Content-Type, X-Requested-With, ...
#    preflight_max_age: 600
```

- **Untuk apa**: aturan CORS — mengizinkan aplikasi web browser di domain lain memanggil API ORS langsung (browser mengirim preflight `OPTIONS`).
- **Kapan diaktifkan**: jika frontend JavaScript Anda memanggil `localhost:8080` langsung dari browser. **Klien server-side (PHP/Guzzle) tidak butuh CORS sama sekali.**
- **Dampak `allowed_origins: "*"`**: situs web manapun bisa memakai ORS Anda dari browser pengunjungnya — untuk produksi, isi dengan domain spesifik aplikasi Anda.

### 3.6 Blok komentar — `ors.endpoints:*`

```yaml
#  endpoints:
#    routing:
#      enabled: true
#      attribution: openrouteservice.org, OpenStreetMap contributors, tmc - BASt
#      gpx_name: ORSRouting
#      maximum_avoid_polygon_area: 200000000
#      maximum_avoid_polygon_extent: 20000
#      maximum_alternative_routes: 3
#    matrix: { enabled: true, maximum_routes: 2500, ... }
#    isochrones: { enabled: true, maximum_locations: 2, ... }
#    snap: { enabled: true, maximum_locations: 5000 }
#    match: { enabled: true, maximum_search_radius: 500 }
#    export: { enabled: true }
```

| Endpoint | Status di instance Anda | Fungsi setting |
|---|---|---|
| `routing` | Aktif (default) | `attribution` muncul di respons (kewajiban atribusi OSM); `maximum_alternative_routes` membatasi `target_count` rute alternatif; `maximum_avoid_polygon_*` membatasi ukuran poligon penghindaran; field `gpx_*` untuk output format GPX |
| `matrix` | Aktif — **terverifikasi 200** | `maximum_routes` (maks sel matriks per request, default ~2500 = 50×50) — **ini limit yang memukul VROOM**; `u_turn_costs` biaya putar balik di matrix |
| `isochrones` | Aktif — terverifikasi 200 | `maximum_locations` titik pusat (default 2!), `maximum_intervals`, `maximum_range_*` untuk batas jangkauan waktu/jarak; `fastisochrones` untuk algoritma cepat range besar |
| `snap` | Aktif — terverifikasi 200 | `maximum_locations` 5000 titik per request |
| `match` (map matching GTFS) | Tidak terverifikasi | Untuk public-transit — tidak relevan dengan setup Anda |
| `export` | Aktif — terverifikasi 200 | Ekspor graph dalam bbox |

**Dampak utama jika mengaktifkan blok ini**: Anda bisa **mematikan** endpoint yang tidak dipakai (`enabled: false`) — permukaan API lebih kecil = lebih aman. Sebaliknya, menaikkan limit = klien boleh request lebih berat.

> **Catatan penting untuk VROOM**: setiap optimasi VRP memanggil endpoint matrix. Kalau jumlah lokasi × kendaraan request VROOM melebihi `maximum_routes` matrix ORS, optimasi gagal di tengah jalan.

### 3.7 Blok komentar — `ors.engine:` (bagian paling "dalam")

```yaml
#  engine:
#    init_threads: 1
#    preparation_mode: false
#    graphs_data_access: RAM_STORE
#    dynamic_data:
#      enabled: false
#    elevation:
#      preprocessed: false
#      data_access: MMAP
#      cache_clear: false
#      provider: multi
#      cache_path: elevation_cache
```

| Setting | Fungsi | Kapan diubah | Dampak |
|---|---|---|---|
| `init_threads` | Thread untuk loading graph saat startup | Aktifkan >1 jika multi-profil | Dengan 1 profil tidak berpengaruh |
| `preparation_mode` | `true` = hanya build graph lalu exit (tanpa serve API) | Pipeline build graph terpisah (mis. build di mesin kuat, copy ke prod) | Mode headless — API tidak jalan |
| `graphs_data_access` | `RAM_STORE` = graph dimuat penuh ke RAM; alternatif `MMAP` = dipetakan dari disk | `MMAP` untuk RAM sangat terbatas | **RAM_STORE lebih cepat** (pilihan tepat untuk Anda); MMAP mengorbankan kecepatan demi memori |
| `dynamic_data.enabled` | Data dinamis (traffic real-time) | Hanya kalau punya feed traffic | Perlu sumber data eksternal; skip |
| `elevation.preprocessed` | Pakai file elevasi yang sudah diproses | Setup lanjutan | Tidak perlu |
| `elevation.data_access` | `MMAP` = tile SRTM dipetakan dari disk saat build | Biarkan | Sudah benar untuk hemat RAM |
| `elevation.cache_clear` | Hapus cache elevasi saat start | Jika tile corrupt | Menghapus ~564 MB cache → rebuild lambat (re-download) |
| `elevation.provider` | Sumber tile elevasi (`multi` = multi-provider) | Biarkan | — |
| `elevation.cache_path` | Lokasi cache | Biarkan | Sudah sinkron dengan bind mount |

```yaml
#    profile_default:
#      enabled: false
#      graph_path: graphs
#      build:
#        source_file:
#        elevation: true
#        instructions: true
#        optimize: false
#        traffic: false
#        encoder_flags_size: 8
#        location_index_resolution: 500
#        location_index_search_iterations: 4
#        preparation:
#          min_network_size: 200
#          methods:
#            lm: { enabled: true, threads: 1, weightings: recommended,shortest, landmarks: 16 }
```

| Setting | Fungsi | Catatan |
|---|---|---|
| `graph_path` | Folder output graph | Default `graphs` → `ors-docker/graphs/` |
| `build.elevation` | Sertakan data ketinggian di graph (routing sadar tanjakan) | `true` relevan untuk profil sepeda/jalan kaki; untuk `driving-car` efeknya kecil |
| `build.instructions` | Bangun data instruksi navigasi | `true` → respons `directions` berisi langkah "belok kiri di Jalan X" |
| `build.optimize` | Optimasi ukuran graph | Eksperimental |
| `build.encoder_flags_size` | Ukuran bit field flag jalan | Jangan disentuh — menentukan kompatibilitas format graph |
| `location_index_resolution` / `search_iterations` | Granularitas snapping | `500`/`4` sudah seimbang; resolusi lebih kecil = build lebih lambat, snapping lebih tepat |
| `preparation.methods.lm` | Persiapan **landmark** untuk query fleksibel (recommended/shortest) | Tanpa LM, weighting alternatif jadi lambat; `landmarks: 16` default aman |

### 3.8 Blok komentar — `ors.engine.profiles:*` (contoh per-profil)

Bagian 190–361 berisi template per-profil (`driving-car`, `driving-hgv`, `cycling-*`, `foot-*`, `wheelchair`, `public-transport`). Ini **bukan sekadar contoh** — ini cara resmi mengaktifkan profil tambahan:

```yaml
#      driving-hgv:
#        encoder_name: driving-hgv
#        build:
#          encoder_options:
#            turn_costs: true
#            use_acceleration: true
#          preparation:
#            methods:
#              ch: { enabled: true, weightings: recommended }
#              core: { enabled: true, weightings: recommended,shortest, landmarks: 64 }
#          ext_storages:
#            HeavyVehicle: { restrictions: true }
#            Tollways:
```

Untuk menambah profil (mis. HGV untuk truk di prod):

1. Salin blok profil dari template, uncomment, tambahkan `enabled: true`.
2. `ext_storages` menentukan data jalan ekstra yang disimpan (HeavyVehicle restrictions, Tollways, WayCategory, WaySurfaceType) — memperkaya respons tapi menambah ukuran graph.
3. `preparation.methods`: `ch` (contraction hierarchies — tercepat, tapi kaku), `core`+`lm` (lebih fleksibel untuk weighting alternatif). Template sudah menyetel kombinasi yang disarankan per profil.
4. **Dampak nyata**: tiap profil menambah waktu build dan RAM (aturan `PBF × profil × 2` untuk XMX). Jangan lupa tambahkan profilnya juga ke `routingServers.ors` di `vroom-conf/config.yml`.
5. Profil `public-transport` butuh file GTFS terpisah (`gtfs_file`) — setup khusus, di luar cakupan deployment Anda.

---

## 4. `vroom-conf/config.yml`

File ini **tidak punya bagian yang dikomentari** — semuanya aktif.

```yaml
cliArgs:
  geometry: false
  planmode: false
  threads: 4
  explore: 5
  limit: '1mb'
  logdir: '..'
  logsize: '100M'
  maxlocations: 1000
  maxvehicles: 200
  override: ['c', 'g', 'l', 't', 'x']
  path: ''
  port: 3000
  router: 'ors'
  timeout: 300000
  baseurl: '/'
```

| Key | Arti | Kapan diubah |
|---|---|---|
| `geometry` | Sertakan polyline rute di respons | Set `true` jika frontend butuh menggambar rute di peta (respons jadi jauh lebih besar) |
| `planmode` | Mode "plan" — solver mencari penjadwalan multi-hari | Skenario VRP kompleks lanjutan; biasanya `false` |
| `threads` | Inti CPU solver | Naikkan kalau CPU tersedia dan request VRP besar |
| `explore` | Kedalaman eksplorasi solusi 0–5 | `5` = kualitas terbaik, paling lambat. Turunkan ke `3`–`4` jika request besar timeout |
| `limit` | Ukuran maksimum body JSON | `1mb` cukup untuk ~1000 lokasi; naikkan kalau payload kompleks ditolak |
| `logdir` / `logsize` | Lokasi & rotasi log akses | `'..'` relatif ke `/conf` → mendarat di `vroom-conf/access.log` di host Anda |
| `maxlocations` | Maks total lokasi (job + shipment) | `1000` — di atas ini request ditolak `code:2` |
| `maxvehicles` | Maks kendaraan per request | `200` |
| `override` | Flag CLI yang boleh ditimpa klien per-request (`c`=planmode, `g`=geometry, `l`=limit, `t`=threads, `x`=explore) | Menghapus dari daftar = mengunci opsi itu |
| `port` | Port HTTP internal | Sinkron dengan `ports:` di compose |
| `router` | Backend routing | Harus `ors` untuk stack ini |
| `timeout` | Batas solver (ms) | `300000` = 5 menit; naikkan untuk VRP besar, tapi perhatikan juga timeout klien PHP Anda |
| `baseurl` | Prefix URL API | `'/'` standar |

```yaml
routingServers:
  osrm: { car: {host: '0.0.0.0', port: '5000'}, ... }   # inert — template
  ors:
    driving-car:   { host: 'ors-app/ors/v2', port: '8082' }
    driving-hgv:   { host: 'ors-app/ors/v2', port: '8082' }
    cycling-regular: { host: 'ors-app/ors/v2', port: '8082' }
    ... (8 profil total)
  valhalla: { ... }                                      # inert — template
```

- **Fungsi**: memetakan "nama profil di request VROOM" → "alamat backend routing".
- **`ors-app/ors/v2`**: hostname `ors-app` (nama container di `ors-network`) + path `/ors/v2` — VROOM memanggil `http://ors-app:8082/ors/v2/matrix/...` dan `/directions/...` di balik layar.
- **Catatan**: 8 profil terdaftar tapi hanya `driving-car` yang hidup di ORS — request `profile: driving-hgv` lolos validasi VROOM lalu gagal di ORS dengan error backend (bukan "profil tidak dikenal" yang jelas). Untuk kejelasan, daftar bisa dipangkas ke `driving-car` saja.
- Blok `osrm`/`valhalla` diabaikan selama `router: 'ors'` — host `0.0.0.0` mereka hanyalah placeholder template.

---

## 5. `vroom-conf/vroom-conf.yml`

File catatan berbahasa Indonesia (komentar: "Konfigurasi Server", "Menghubungkan ke ORS") dengan skema `cliargs`/`routers` yang **tidak valid** untuk vroom-docker.

- **Status: file mati.** Image vroom-docker hanya membaca `/conf/config.yml`. Mengedit file ini tidak mengubah apa pun.
- Niat isinya (mengaktifkan `geometry` dan menunjuk ORS) sebenarnya sudah tercakup di `config.yml` yang benar.
- **Rekomendasi: hapus** atau rename menjadi `vroom-conf.yml.bak` supaya tidak ada yang salah edit. Direktori kosong `ors-docker/ors-conf/ors-config.yml/` juga artefak serupa (bind-mount gagal) — aman dihapus.

---

## 6. File `example-*`

| File | Peran |
|---|---|
| `ors-docker/config/example-ors-config.yml` | Referensi lengkap upstream: contoh minimal + semua opsi dikomentari. **Jangan diedit** — salin bagian yang perlu ke `ors-config.yml` |
| `ors-docker/config/example-ors-config.env` | Referensi yang sama dalam format env var — template untuk `env_file:` di compose |

Catatan: keduanya berasal dari versi image yang didownload — isinya bisa sedikit berbeda antar versi ORS (mis. `matrix.maximum_routes` vs `maximum_locations` di template berbeda). Selalu cocokkan dengan dokumentasi versi yang terpasang.

---

## 7. Referensi cepat: apa yang diubah untuk apa

| Kebutuhan | File | Yang diubah |
|---|---|---|
| Ganti peta (Jawa → Indonesia) | `ors-config.yml` | `source_file` → PBF baru; lalu `REBUILD_GRAPHS: True` di compose untuk satu start |
| RAM terbatas / perbesar heap | `docker-compose.yml` | `XMS`/`XMX` (aturan: PBF × profil × 2) |
| Tambah profil (hgv, sepeda) | `ors-config.yml` + `vroom-conf/config.yml` | Aktifkan blok profil di ORS **dan** pastikan ada di `routingServers.ors` VROOM; naikkan `XMX` |
| Frontend butuh polyline rute | `vroom-conf/config.yml` | `geometry: true` (atau per-request via `g` di `override`) |
| VRP besar timeout | `vroom-conf/config.yml` | `timeout` ↑, pertimbangkan `explore` ↓ |
| Request VRP ditolak `code:2` | `vroom-conf/config.yml` | `maxlocations`/`maxvehicles`/`limit` |
| Browser kena CORS | `ors-config.yml` | Uncomment `ors.cors`, isi `allowed_origins` domain Anda (bukan `*`) |
| API docs interaktif | `ors-config.yml` | Uncomment `springdoc` → buka `/ors/swagger-ui` |
| ORS tidak bangun setelah crash | `docker-compose.yml` | Tambah `restart: unless-stopped` di `ors-app` |
| VROOM 500 saat ORS build | `docker-compose.yml` | Aktifkan `healthcheck` ors-app + `depends_on: condition: service_healthy` |
| Debug masalah routing | `docker-compose.yml` | `CONTAINER_LOG_LEVEL: DEBUG` sementara, lalu kembalikan |
