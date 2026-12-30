# Ikhtisar Proyek

## 1. Ikhtisar Proyek

- **Nama / jenis**: `ors` — repositori infrastruktur/deployment (stack Docker Compose), **bukan** repositori source code aplikasi. Tidak ada kode aplikasi, tidak ada package manifest, tidak ada test suite, dan tidak ada riwayat Git di direktori ini.
- **Tujuan**: Menjalankan stack routing dan optimasi rute self-hosted yang terdiri dari dua service pihak ketiga:
  - **openrouteservice (ORS)** — menyediakan API geospasial untuk routing, matrix, isochrones, snap, dan lainnya di atas data OpenStreetMap.
  - **VROOM** — optimizer vehicle routing problem (VRP) yang menggunakan ORS sebagai backend routing (matriks durasi/jarak).
- **Pengguna / konsumen target**: Aplikasi klien eksternal. Bukti dari `vroom-conf/access.log` menunjukkan request `POST /` yang berhasil dari HTTP client PHP (`GuzzleHttp/7`, mis. backend Laravel/PHP) dan dari Postman. Aplikasi konsumen tersebut bukan bagian dari repositori ini.
- **Cakupan**: Deployment lokal/privat dari stack routing berbasis ORS, dikonfigurasi untuk satu profil `driving-car` di atas extract OSM berukuran besar (`java-latest.osm.pbf`, ~845 MB — konvensi penamaan Geofabrik mengindikasikan region pulau Jawa, Indonesia).
- **Status implementasi**: Stack terbukti pernah berjalan (log menunjukkan graph build ORS yang selesai dan respons HTTP 200 dari VROOM). Namun, routing graph yang tersimpan saat ini **belum lengkap** (lihat Bagian 15).

## 2. Stack Teknologi

| Komponen | Versi | Fungsi dalam proyek | Bukti |
|---|---|---|---|
| Docker Compose | Format Compose file (tanpa key `version`; sintaks v2) | Mengorkestrasi kedua service dan bridge network bersama | `docker-compose.yml` |
| openrouteservice | image `openrouteservice/openrouteservice:latest`; runtime terobservasi **v9.7.0**, Java 21.0.9, GraphHopper v4.12.0 | Routing engine / HTTP API (Spring Boot, listen di port container 8082) | `docker-compose.yml` (`services.ors-app`); `ors-docker/logs/ors.log` |
| VROOM | image `ghcr.io/vroom-project/vroom-docker:latest` (wrapper vroom-express, front end Node.js/Express) | API optimasi VRP (port container 3000) | `docker-compose.yml` (`services.vroom`); `vroom-conf/config.yml` |
| Data OSM PBF | `java-latest.osm.pbf` (845 MB, timestamp OSM 2026-01-12 menurut log ORS) | Data sumber jaringan jalan untuk graph building | `ors-docker/java-latest.osm.pbf`; `ors-docker/config/ors-config.yml` |
| Tile elevasi SRTM | 5 tile tercache (`srtm_57_12` … `srtm_60_14`) | Cache data elevasi yang dipakai saat graph build | `ors-docker/elevation_cache/` |
| Java (di dalam container ORS) | 21.0.9 (dari image) | Runtime ORS; heap dikonfigurasi via env var `XMS`/`XMX` | `docker-compose.yml`, `ors-docker/logs/ors.log` |

Catatan:
- Kedua image service di-pin ke `:latest` — tidak ada version pinning yang reproducible di repositori ini.
- **Tidak ada Dockerfile** di repositori meskipun `docker-compose.yml` mendeklarasikan section `build` (lihat Bagian 15).

## 3. Ikhtisar Arsitektur

Dua container pada bridge network buatan user. Klien berkomunikasi ke port published masing-masing service; VROOM berkomunikasi ke ORS melalui network internal.

```mermaid
flowchart LR
    subgraph Host
        Client[Klien eksternal<br/>mis. aplikasi PHP/Guzzle, Postman]
    end

    subgraph Docker["bridge network: ors-network"]
        VROOM["vroom-server<br/>ghcr.io/vroom-project/vroom-docker<br/>port 3000"]
        ORS["ors-app<br/>openrouteservice/openrouteservice<br/>port 8082 (+9001 mgmt)"]
    end

    Client -->|"HTTP :3000 (POST / — job VRP)"| VROOM
    Client -->|"HTTP :8080 → :8082 (routing/matrix/dll.)"| ORS
    VROOM -->|"request matrix/directions<br/>http://ors-app:8082/ors/v2"| ORS

    ORS --- Vol1["bind mount ./ors-docker → /home/ors<br/>(graphs, config, logs, PBF, elevation_cache)"]
    VROOM --- Vol2["bind mount ./vroom-conf → /conf<br/>(config.yml, access.log)"]
```

Batasan dan relasi utama:

- `vroom` memiliki `depends_on: ors-app` dan `restart: always`; `ors-app` tidak memiliki restart policy dan healthcheck-nya dikomentari (`docker-compose.yml`).
- Routing backend VROOM dipatok ke ORS via `VROOM_ROUTER=ors` (env compose) dan `cliArgs.router: 'ors'` plus pemetaan host/port `routingServers.ors.*` yang menunjuk ke `ors-app/ors/v2:8082` (`vroom-conf/config.yml`).
- Seluruh state persisten ORS berada di satu bind mount `./ors-docker → /home/ors`.

## 4. Struktur Repositori

```
ors/
├── docker-compose.yml               # Definisi service: ors-app + vroom, network, port, env
├── .gitignore                       # Mengecualikan data runtime (graphs, elevation_cache, logs, files, *.osm.pbf)
├── ors-docker/                      # Di-bind-mount ke ors-app sebagai /home/ors
│   ├── config/
│   │   ├── ors-config.yml           # Konfigurasi ORS AKTIF (lihat Bagian 9)
│   │   ├── example-ors-config.yml   # Konfigurasi referensi lengkap upstream (dikomentari)
│   │   └── example-ors-config.env   # Setting yang sama sebagai properti gaya env (dikomentari)
│   ├── elevation_cache/             # Tile SRTM tercache (~564 MB, dihasilkan runtime)
│   ├── files/
│   │   └── example-heidelberg.test.pbf  # Test extract kecil bawaan upstream (saat ini tidak dipakai)
│   ├── graphs/
│   │   └── driving-car/             # Routing graph hasil build (~1.1 GB, runtime)
│   ├── java-latest.osm.pbf          # Extract OSM sumber yang aktif (~845 MB)
│   ├── logs/
│   │   └── ors.log                  # Log aplikasi ORS (dihasilkan runtime)
│   └── ors-conf/
│       └── ors-config.yml/          # DIREKTORI kosong bernama seperti file — artefak liar (Bagian 15)
└── vroom-conf/                      # Di-bind-mount ke vroom-server sebagai /conf
    ├── config.yml                   # Konfigurasi VROOM AKTIF (cliArgs + routingServers)
    ├── vroom-conf.yml               # Draft beranotasi, tampaknya tidak dipakai (Bagian 15)
    └── access.log                   # Log akses HTTP VROOM (dihasilkan runtime)
```

- **Entry point**: `docker-compose.yml` — satu-satunya definisi executable di repo.
- **Konfigurasi aktif**: `ors-docker/config/ors-config.yml` dan `vroom-conf/config.yml`.
- Semua isi `ors-docker/graphs`, `elevation_cache`, `logs`, `files`, serta file `.osm.pbf` adalah data runtime yang dikecualikan oleh `.gitignore`.

## 5. Fitur dan Modul Fungsional

### Service `ors-app` (`docker-compose.yml`)

- Menjalankan ORS dengan **satu profil aktif: `driving-car`** (`ors-docker/config/ors-config.yml`, `ors.engine.profiles.driving-car.enabled: true`).
- Membangun routing graph dari `/home/ors/java-latest.osm.pbf` (`profile_default.build.source_file`).
- Limit service yang dilonggarkan dibanding default upstream: `maximum_distance`, `maximum_distance_dynamic_weights`, `maximum_distance_avoid_areas`, `maximum_distance_alternative_routes`, `maximum_distance_round_trip_routes`, dan `maximum_visited_nodes` semuanya diset ke **1.000.000**; `maximum_waypoints: 50`; `maximum_snapping_radius: 400`; `allow_custom_models: true`.
- Pemetaan port: host **8080 → 8082** (HTTP API), host **9001 → 9001** (manajemen/monitoring).
- Heap JVM: `XMS: 1g`, `XMX: 4g`; `REBUILD_GRAPHS: False`; `CONTAINER_LOG_LEVEL: INFO`.

### Service `vroom` (`docker-compose.yml`)

- HTTP API `vroom-express` di host **:3000**, dikonfigurasi oleh `vroom-conf/config.yml` (`/conf/config.yml` di dalam container):
  - `cliArgs`: `threads: 4`, `explore: 5`, `limit: '1mb'` ukuran request maksimum, `maxlocations: 1000`, `maxvehicles: 200`, `timeout: 300000` ms, `geometry: false` (geometri rute tidak dikembalikan secara default), `port: 3000`, `router: 'ors'`.
  - `routingServers.ors`: memetakan delapan profil ORS (`driving-car`, `driving-hgv`, `cycling-*`, `foot-*`) ke `ors-app/ors/v2:8082`. Hanya `driving-car` yang benar-benar ada di sisi ORS saat ini — request yang memaksa profil lain akan gagal di upstream.
  - Section `osrm` dan `valhalla` di `config.yml` adalah sisa template upstream yang tidak aktif (host `0.0.0.0`, tidak dipakai selama `router: 'ors'`).

## 6. Alur Aplikasi Penting

### Request optimasi VRP (alur utama)

1. Klien mengirim `POST /` ke `vroom-server:3000` dengan payload JSON VROOM (jobs/shipments/vehicles).
2. vroom-express memvalidasi ukuran (`limit: 1mb`) dan memanggil solver VROOM (`threads: 4`, `explore: 5`).
3. VROOM meminta matriks waktu-tempuh/jarak dari ORS di `http://ors-app:8082/ors/v2` menggunakan profil yang tersirat dari definisi vehicle (`driving-car` secara default).
4. ORS menjawab dari graph in-memory (`RAM_STORE` sesuai default upstream; konfigurasi aktif tidak menimpa `graphs_data_access`).
5. VROOM menghitung rute teroptimasi dan mengembalikan JSON ke klien (tanpa geometri polyline kecuali `geometry` diaktifkan).
6. Setiap request dicatat ke `vroom-conf/access.log`.

Perilaku terobservasi: `access.log` berisi respons `200` maupun periode respons `500`; respons `500` bertepatan dengan jendela graph-building ORS di `ors.log` (inferensi — ORS tidak tersedia/belum siap selama build).

### Alur startup ORS / graph build

1. Container start → entrypoint membaca `/home/ors/config/ors-config.yml` (terkonfirmasi di `ors.log`: "ORS config file found at: /home/ors/config/ors-config.yml").
2. Jika tidak ada graph valid di `/home/ors/graphs/driving-car` (kondisi saat ini — hanya `gh.lock`), ORS membangun graph dari `java-latest.osm.pbf`, mengunduh/memakai tile elevasi SRTM ke `elevation_cache`.
3. Graph build memakan waktu **~12–15 menit** di hardware ini (bukti log: build `java-latest.osm.pbf` memakan 741–861 detik pada 19/20-02-2026). Selama build, ORS tidak dapat melayani request.
4. Pada start berikutnya, graph dimuat dari disk — kecuali `REBUILD_GRAPHS=True` atau `source_file`/konfigurasi berubah dengan cara yang menginvalidasi graph.

## 7. Model Data dan Persistensi

Tidak ada database. Persistensi berbasis file, semuanya di bawah bind mount `./ors-docker`:

| Data | Lokasi | Catatan |
|---|---|---|
| Extract OSM sumber | `ors-docker/java-latest.osm.pbf` (~845 MB) | Input graph build; harus diganti manual untuk memperbarui data peta |
| Routing graph | `ors-docker/graphs/<profil>/` | Output GraphHopper; graph `driving-car` ter-build per 28-10-2026 (~1.1 GB, 4,39 jt node / 5,33 jt edge) |
| Cache elevasi | `ors-docker/elevation_cache/` | Tile SRTM yang diunduh saat build; dipakai ulang antar rebuild |
| Log ORS | `ors-docker/logs/ors.log` | Log aplikasi; `CONTAINER_LOG_LEVEL` mengatur verbositas |
| Log akses VROOM | `vroom-conf/access.log` | Log request HTTP yang ditulis di samping `/conf` (`logdir: '..'`) |

Siklus hidup data: memperbarui peta berarti mengganti PBF, menyetel `REBUILD_GRAPHS: True` (atau menghapus `graphs/`), lalu restart — perkirakan jendela build yang panjang.

## 8. API dan Integrasi Eksternal

| Boundary | Endpoint | Catatan |
|---|---|---|
| ORS API | `http://<host>:8080/ors/v2/...` | Directions, matrix, isochrones, snap, dll. (ORS v2 API). Endpoint health tersedia di `/ors/v2/health` (direferensikan healthcheck yang dikomentari). |
| Manajemen ORS | `http://<host>:9001` | Port monitoring opsional yang dipublish oleh compose. |
| VROOM API | `http://<host>:3000/` | `POST /` dengan JSON VROOM; `GET /health` dipakai health check (teramati di `access.log`). |
| VROOM → ORS | `http://ors-app:8082/ors/v2` | Trafik khusus internal melalui `ors-network`. |

- **Autentikasi/otorisasi**: tidak diimplementasikan — kedua API tidak terautentikasi; pengendalian exposure sepenuhnya di lapisan network/firewall.
- **Service eksternal**: container registry upstream (Docker Hub, GHCR) untuk image; OSM/Geofabrik sebagai asal PBF (unduh manual, tidak otomatis); provider elevasi SRTM diambil saat graph build oleh ORS (`elevation.provider` dibiarkan di default upstream `multi`).
- **Konsumen diketahui**: aplikasi PHP (user agent `GuzzleHttp/7` di `vroom-conf/access.log`) — eksternal terhadap repo ini.

## 9. Konfigurasi dan Environment

### ORS (`ors-app`)

Presedensi konfigurasi di image ORS: environment variable menimpa file YAML. YAML aktif: `ors-docker/config/ors-config.yml` → ter-mount di `/home/ors/config/ors-config.yml`.

Environment variable level compose (`docker-compose.yml` → `services.ors-app.environment`):

| Variabel | Nilai | Fungsi |
|---|---|---|
| `REBUILD_GRAPHS` | `False` | Memaksa rebuild graph saat start jika `True` |
| `CONTAINER_LOG_LEVEL` | `INFO` | Verbositas log entrypoint (DEBUG/INFO/WARNING/ERROR/CRITICAL) |
| `XMS` / `XMX` | `1g` / `4g` | Heap awal/maksimum JVM; aturan praktis di komentar: `ukuran PBF × jumlah profil × 2` |
| `ADDITIONAL_JAVA_OPTS` | `""` | Flag JVM tambahan |
| `ORS_CONFIG_LOCATION` | *(dikomentari)* | Jika diaktifkan, menimpa default `/home/ors/config/ors-config.yml` |

Pengaturan YAML aktif (`ors-docker/config/ors-config.yml`, baris 5–24): `source_file`, maksimum service (Bagian 5), dan `profiles.driving-car.enabled: true`. Sisanya adalah materi referensi yang dikomentari; blok komentar besar adalah template upstream.

### VROOM (`vroom`)

| Konfigurasi | Lokasi | Catatan |
|---|---|---|
| `config.yml` | `vroom-conf/config.yml` → `/conf/config.yml` | Aktif; `cliArgs` + `routingServers` (lihat Bagian 5) |
| `VROOM_ROUTER` | env compose = `ors` | Memilih routing backend |

Tidak ada secret, API key, atau kredensial di mana pun di repositori ini.

## 10. Setup Development dan Command Umum

Prasyarat: Docker Engine + Docker Compose v2; RAM cukup (heap ORS sendiri hingga 4 GB) dan disk (~2+ GB untuk PBF + graph + cache elevasi). Command dijalankan dari root repositori.

| Tugas | Command | Terverifikasi? |
|---|---|---|
| Menjalankan stack | `docker compose up -d` | Penggunaan compose standar; tidak dieksekusi saat inspeksi |
| Mengikuti log | `docker compose logs -f ors-app` / `-f vroom` | Tidak dieksekusi |
| Menghentikan | `docker compose down` | Tidak dieksekusi |
| Rebuild graph | set `REBUILD_GRAPHS: True` di `docker-compose.yml`, lalu `docker compose up -d` (kembalikan ke `False` setelahnya) | Terdokumentasi di komentar compose; tidak dieksekusi |
| Health check | `curl http://localhost:8080/ors/v2/health` dan `curl http://localhost:3000/health` | Endpoint health direferensikan di komentar compose dan teramati di `access.log`; tidak dieksekusi |

Catatan operasional penting:

- `docker compose up -d --build` / `docker compose build` **akan gagal**: `services.ors-app.build.context: ./` dengan `target: publish` merujuk ke Dockerfile yang tidak ada di repositori ini (disalin dari repo ORS upstream). Gunakan `up -d` biasa, yang mengandalkan entri `image:`.
- Start pertama (atau start apa pun selama `graphs/driving-car` belum lengkap) memicu graph build ~12–15 menit — ORS dan karena itu pemanggilan matrix oleh VROOM tidak tersedia selama itu.

## 11. Testing dan Quality Assurance

Tidak ada kode test, konfigurasi test, pipeline CI, linting, atau tooling coverage di repositori ini. Verifikasi hanya bersifat operasional: health container (endpoint `/health`) dan inspeksi `ors-docker/logs/ors.log` / `vroom-conf/access.log`.

## 12. Build, Deployment, dan Operasional

- **Build**: tidak ada. Service berjalan dari image yang dipublish (`openrouteservice/openrouteservice:latest`, `ghcr.io/vroom-project/vroom-docker:latest`).
- **Runtime**: `docker compose up -d` memunculkan `ors-network` dan kedua container. `vroom` start setelah `ors-app` (hanya urutan dependensi — tanpa menunggu readiness) dan memiliki `restart: always`.
- **Port**: `8080` (ORS API), `9001` (manajemen ORS), `3000` (VROOM).
- **Log**: `ors-docker/logs/ors.log` (file) dan `docker compose logs`; trafik HTTP VROOM di `vroom-conf/access.log` (pengaturan rotasi `logsize: '100M'` di `config.yml`).
- **Health check**: healthcheck ORS didefinisikan tetapi **dikomentari**; `/health` VROOM dapat dijangkau tetapi tidak terhubung ke compose.
- **Update data peta**: manual — ganti `java-latest.osm.pbf`, lalu paksa rebuild (Bagian 10).
- **Shutdown/pemulihan**: `depends_on` tidak menunggu readiness ORS, sehingga VROOM dapat menerima request sebelum graph ORS dimuat/dibangun dan akan mengembalikan error selama jendela itu (konsisten dengan `500` yang teramati).

## 13. Keamanan dan Reliabilitas

Terimplementasi / terkonfirmasi:

- Tidak ada kredensial, secret, atau endpoint privat yang tersimpan di repositori.
- Limit level service ada di kedua sisi: VROOM `limit: 1mb`, `maxlocations: 1000`, `maxvehicles: 200`, `timeout: 300000`; limit service `maximum_*` ORS (walau semua limit jarak/node dinaikkan ke 1.000.000 — secara efektif sangat permisif untuk instance self-hosted).
- Bridge network mengisolasi trafik antar-service; hanya tiga port host yang dipublish.

Tidak diimplementasikan / risiko:

- **Tidak ada autentikasi maupun TLS** di kedua API — siapa pun yang dapat menjangkau port 8080/3000 dapat memakai service.
- `restart: always` hanya di VROOM; ORS tidak memiliki restart policy dan tidak ada healthcheck aktif — crash ORS memerlukan restart manual.
- Image di-pin ke `:latest` → upgrade bersifat implisit saat pull, tanpa reprodusibilitas versi.
- Kedua API bind ke semua interface host (`0.0.0.0`) secara default melalui port yang dipublish.

## 14. Konvensi Kode dan Aturan Arsitektur

Bukan repositori kode, sehingga konvensi berlaku pada manajemen konfigurasi:

- Kustomisasi ORS dilakukan dengan mengedit `ors-docker/config/ors-config.yml` (blok aktif minimal di atas, baris 5–24), mempertahankan template upstream yang dikomentari di bawahnya sebagai referensi — ini pola yang sudah dipakai.
- Utamakan edit YAML atau override `environment:` di compose; jangan mengedit file `example-ors-config.*` — keduanya adalah referensi upstream.
- Konfigurasi VROOM tetap di `vroom-conf/config.yml` menggunakan skema upstream `cliArgs`/`routingServers`.
- Artefak hasil runtime (graph, cache, log, PBF) harus tetap di luar version control — sudah ditegakkan oleh `.gitignore`.

## 15. Batasan Penting dan Isu yang Diketahui

| Isu | Bukti | Dampak |
|---|---|---|
| Section `build:` mereferensikan Dockerfile yang tidak ada | `docker-compose.yml` (`context: ./`, `target: publish`); tidak ada `Dockerfile*` di repo | `--build` gagal; tidak berbahaya untuk `up` biasa tetapi menyesatkan |
| Graph build lama saat cold start | Log `ors.log`: build `java-latest.osm.pbf` memakan 741–1087 detik | Setiap rebuild (PBF baru / `REBUILD_GRAPHS=True`) membuat ORS tidak melayani request ~12–18 menit |
| `ors-docker/ors-conf/ors-config.yml` adalah **direktori kosong**, bukan file | `ls` menunjukkan ia adalah direktori | Artefak liar (khas dari bind-mount yang dibuat untuk file yang tidak ada); tidak direferensikan compose, tetapi membingungkan dan tidak boleh di-mount sebagai sumber konfigurasi |
| `vroom-conf/vroom-conf.yml` tampaknya tidak dipakai dan memakai skema non-standar (`cliargs`, `routers.ors.profile`) | Bandingkan dengan `vroom-conf/config.yml` dan format vroom-docker upstream (`/conf/config.yml` yang dibaca image) | Edit ke file itu tidak berpengaruh; risiko mengonfigurasi file yang salah |
| Konfigurasi VROOM memetakan 8 profil ORS, tetapi hanya `driving-car` yang aktif di ORS | `vroom-conf/config.yml` `routingServers.ors.*` vs `ors-docker/config/ors-config.yml` | Request yang memakai profil lain gagal di ORS |
| `REBUILD_GRAPHS: False` | `docker-compose.yml` | Setelah mengganti PBF, graph diam-diam basi kecuali rebuild dipaksa atau `graphs/` dikosongkan |
| Tag image `:latest` | `docker-compose.yml` | Deployment tidak reproducible; versi drift saat pull (ORS teramati 9.7.0) |
| Tidak ada gerbang readiness untuk ORS | `depends_on` tanpa `condition:`; healthcheck dikomentari | VROOM menerima trafik saat ORS masih build → error di sisi klien (`500` teramati di `access.log`) |
| Ukuran heap (`XMX: 4g`) nyaris pas dengan kebutuhan workload | Log menunjukkan ~3,95 GB terpakai saat build | Graph build untuk extract lebih besar atau profil lebih banyak bisa OOM; komentar compose memberi aturan sizing |

## 16. Indeks Dokumentasi

| File | Deskripsi |
|---|---|
| `docker-compose.yml` | Dokumen operasional utama — penuh komentar dengan referensi upstream (port, env var, healthcheck, volume) |
| `ors-docker/config/ors-config.yml` | Konfigurasi ORS aktif + template referensi lengkap yang dikomentari |
| `ors-docker/config/example-ors-config.yml` | Contoh minimal upstream + referensi lengkap yang dikomentari |
| `ors-docker/config/example-ors-config.env` | Referensi yang sama dalam bentuk properti gaya env |
| `vroom-conf/config.yml` | Konfigurasi VROOM/vroom-express aktif |
| `vroom-conf/vroom-conf.yml` | Draft konfigurasi beranotasi Bahasa Indonesia (tidak dipakai — lihat Bagian 15) |
| `.documentations/api.md` | Dokumentasi API VROOM + ORS yang terverifikasi (endpoint, parameter, limit, contoh request) |
| `.documentations/konfigurasi.md` | Panduan konfigurasi per-file (fungsi tiap setting aktif & dikomentari, dampaknya, referensi cepat) |
| `README.md` | Ringkasan quickstart deployment |

Referensi eksternal (dari komentar file): dokumentasi Docker ORS `https://giscience.github.io/openrouteservice/run-instance/running-with-docker` dan dokumentasi konfigurasi `.../run-instance/configuration/`; env var entrypoint upstream terdokumentasi di `github.com/GIScience/openrouteservice/docker-entrypoint.sh`.

## 17. Titik Awal yang Direkomendasikan

- **Memahami deployment**: mulai dari `docker-compose.yml`, lalu `ors-docker/config/ors-config.yml` (blok aktif, baris 5–24) dan `vroom-conf/config.yml`.
- **Mengubah limit routing atau menambah profil**: edit `ors-docker/config/ors-config.yml`, lalu rebuild graph. Ingat untuk memperbarui juga `routingServers.ors` di `vroom-conf/config.yml` jika set profil berubah.
- **Mengubah perilaku optimasi**: `vroom-conf/config.yml` `cliArgs` (`threads`, `explore`, `limit`, `timeout`). Jangan mengedit `vroom-conf.yml`.
- **Memperbarui data peta**: ganti `ors-docker/java-latest.osm.pbf`, paksa `REBUILD_GRAPHS: True` untuk satu startup, kembalikan.
- **Troubleshoot kegagalan request**: `vroom-conf/access.log` untuk status HTTP, `ors-docker/logs/ors.log` untuk state engine/graph, `docker compose logs` untuk masalah level container.
- **Troubleshoot startup**: periksa isi `graphs/driving-car/` dan tail `ors.log` — build yang sedang berjalan berarti API belum melayani.

## 18. Cakupan Dokumentasi dan Tingkat Keyakinan

- **Diinspeksi**: semua file di repositori — `docker-compose.yml`, `.gitignore`, ketiga file konfigurasi di `ors-docker/config/`, kedua YAML `vroom-conf`, `ors.log` (head/tail/grep terarah), `vroom-conf/access.log` (sampel), serta layout filesystem termasuk `graphs/`, `elevation_cache/`, dan `ors-conf/`.
- **Terverifikasi oleh bukti**: versi service (dari `ors.log`), presedensi konfigurasi dan lokasi file konfigurasi (dari `ors.log`), durasi graph build, state graph yang belum lengkap, dan trafik klien nyata.
- **Tidak terverifikasi**: container tidak dijalankan dan tidak ada command yang dieksekusi terhadap service; nilai default upstream tepatnya yang tidak di-override konfigurasi aktif (mis. `graphs_data_access`) diinferensikan dari dokumentasi/komentar upstream; identitas geografis `java-latest.osm.pbf` hanya diinferensikan dari nama file.
- **Catatan verifikasi terbaru**: pada 28-10-2026 graph `driving-car` berhasil dibangun ulang (1087 detik); `GET /ors/v2/health` mengembalikan `{"status":"ready"}` dan request `directions` serta `POST /` VROOM terverifikasi berfungsi end-to-end.
- **Asumsi**: `vroom-conf/config.yml` adalah file yang benar-benar dimuat image vroom-docker (perilaku standar `/conf/config.yml`), menjadikan `vroom-conf.yml` konfigurasi mati — ditandai sebagai inferensi.
