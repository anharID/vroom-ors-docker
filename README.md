# ORS + VROOM — Stack Routing Self-Hosted

Stack routing lokal berbasis Docker Compose dengan frontend untuk pengujian API.

- **[openrouteservice (ORS)](https://openrouteservice.org/)** — routing engine di atas data OpenStreetMap (directions, matrix, isochrones, snap, dll.).
- **[VROOM](https://github.com/VROOM-Project/vroom-docker)** — optimizer vehicle routing problem (VRP) yang memakai ORS sebagai backend matriks jarak/waktu.
- **Frontend** untuk menjalankan skenario di peta dan memeriksa request serta respons API.

Dokumentasi teknis lengkap: **[project_overview.md](project_overview.md)** · Dokumentasi API: **[.documentations/api.md](.documentations/api.md)** · Panduan konfigurasi: **[.documentations/konfigurasi.md](.documentations/konfigurasi.md)**.

## Prasyarat

- Docker Engine + Docker Compose v2
- RAM dan ruang disk yang cukup untuk heap ORS, extract PBF, graph, dan cache elevasi. Kebutuhannya mengikuti ukuran extract dan jumlah profil.
- Extract OSM `.osm.pbf` tersedia di path yang ditetapkan oleh `source_file` di `ors-docker/config/ors-config.yml`. Path `/home/ors` di container dipetakan ke `ors-docker/` di host.

## Menjalankan

```bash
docker compose up -d --build
```

> **Cold start:** jika graph belum tersedia di path yang ditetapkan oleh `graph_path`, ORS perlu membangunnya. Waktu build bergantung pada extract dan mesin. Cek indikator graph di frontend atau endpoint health sebelum menjalankan pengujian.

Cek kesiapan:

```bash
curl http://localhost:8080/ors/v2/health   # ORS
curl http://localhost:3000/health        # VROOM
```

Menghentikan:

```bash
docker compose down
```

## Frontend pengujian

Buka **http://localhost:5173** setelah menjalankan Compose. Frontend tersedia saat ORS memuat graph. Buka indikator status di kanan atas untuk melihat profil dan metadata graph dari ORS. Status **VROOM Aktif** menunjukkan health check HTTP berhasil. Jalankan **VROOM Optimization** untuk menguji optimasi lewat ORS. Gunakan tombol **Gelap** atau **Terang** di kanan atas untuk mengganti tema.

1. Pilih **Directions**, **Matrix**, **Isochrones**, **Snap**, atau **VROOM Optimization**. Gunakan **Preset Jakarta** atau masukkan koordinat dan klik peta. Untuk mengisi titik tertentu, gunakan tombol bidik di samping koordinat. Isochrones mendukung hingga lima batas jangkauan per titik. Tombol **Layar penuh** memperbesar peta. Preset VROOM berisi tiga kendaraan dan 15 job. Setelah optimasi, nomor pada peta mengikuti urutan kunjungan tiap kendaraan. Penanda **Depot** menunjukkan titik mulai dan akhir yang sama.
2. Klik **Jalankan**. Lihat hasil di peta dan di bagian **Hasil pengujian**. Tab **Request** dan **Respons** menyediakan struktur JSON yang dapat dibuka, tampilan teks, dan tombol salin. Tab **Respons** juga menyediakan unduhan body asli. **Salin cURL** menyalin perintah Bash yang dapat dijalankan saat frontend aktif.
3. Gunakan mode **JSON** untuk parameter yang belum ada pada form, seperti `shipments` atau custom matrix. Pilih **Export** untuk menguji bounding box. Unduh body respons dari tab **Respons** jika diperlukan.

Compose membangun frontend dan menjalankan ORS serta VROOM dari image yang dideklarasikan. Browser memakai proxy frontend pada origin yang sama. Proxy menghubungi `ors-app:8082` dan `vroom:3000` lewat jaringan Compose. Untuk mengganti tile, set `TILE_URL` dan `TILE_ATTRIBUTION` di file `.env` Compose. Gunakan `TILE_URL=none` untuk menguji tanpa tile.

Perintah diagnostik untuk melihat status container, log, dan metadata graph.

```bash
docker compose ps
docker compose logs -f ors-app vroom frontend
curl http://localhost:8080/ors/v2/status
```

Panduan API dalam bahasa Indonesia tersedia di menu **Dokumentasi** atau di **http://localhost:5173/dokumentasi**. Contoh payload di halaman itu bisa disalin ke editor JSON, dan setiap bagian menyertakan tautan ke sumber resmi.

### Menggunakan ORS dan VROOM dari server

Frontend tetap dibuka di `http://localhost:5173`. Salin `.env.example` ke `.env` di root repo, lalu atur mode dan alamat layanan sesuai kebutuhan.

```dotenv
APP_ENV=prod
ORS_REMOTE_URL=https://ors.example.com/ors/v2
VROOM_REMOTE_URL=https://vroom.example.com
```

- `APP_ENV=local` adalah mode bawaan. Header menampilkan pemilih **Backend**. Opsi **Server** tersedia saat kedua URL remote valid.
- `APP_ENV=prod` menyembunyikan pemilih dan mengunci backend di proxy. Jika kedua URL remote kosong, proxy memakai layanan lokal. Jika URL remote diisi, isi keduanya untuk memakai layanan Server.

Gunakan URL dasar ORS sampai `/ors/v2` dan URL dasar VROOM yang melayani `POST /` serta `GET /health`. Keduanya harus bisa dijangkau dari container frontend. Setelah menyimpan konfigurasi, jalankan `docker compose up -d --no-deps frontend` untuk menerapkannya.

Pastikan VROOM di server menggunakan ORS yang kamu maksud sebagai routing backend dan profilnya cocok dengan `driving-car`. Status dan cURL di frontend mengikuti backend pengujian. Untuk menyalakan frontend saja sejak awal, jalankan `docker compose up -d --build --no-deps frontend`. Gunakan mode `prod` dengan kedua URL remote atau pilih **Server** dalam mode `local`.

## Endpoint

| Service | URL | Keterangan |
|---|---|---|
| Frontend | `http://localhost:5173` | UI dan proxy lokal untuk pengujian ORS dan VROOM |
| ORS API | `http://localhost:8080/ors/v2/...` | Directions, matrix, isochrones, dll. (profil aktif: `driving-car`) |
| ORS monitoring | `http://localhost:9001` | Port manajemen opsional |
| VROOM API | `http://localhost:3000/` | `POST /` dengan payload JSON VROOM |

Kedua API **tanpa autentikasi/TLS** — batasi akses di lapisan network/firewall.

## Struktur Singkat

```
ors/
├── docker-compose.yml        # Definisi service, port, env, network
├── frontend/                 # UI, proxy API, dan Dockerfile
├── ors-docker/               # Bind mount → /home/ors di container ORS
│   ├── config/ors-config.yml # Konfigurasi ORS aktif
│   ├── graphs/               # Routing graph hasil build (runtime)
│   ├── elevation_cache/      # Cache tile SRTM (runtime)
│   ├── logs/ors.log          # Log aplikasi ORS
│   └── java-latest.osm.pbf   # Extract OSM sumber
└── vroom-conf/               # Bind mount → /conf di container VROOM
    ├── config.yml            # Konfigurasi VROOM aktif (cliArgs + routingServers)
    └── access.log            # Log request HTTP
```

## Operasi Umum

| Tugas | Cara |
|---|---|
| Update data peta | Ganti `ors-docker/java-latest.osm.pbf`, set `REBUILD_GRAPHS: True` di `docker-compose.yml`, `up -d`, lalu kembalikan ke `False` |
| Ubah limit routing / tambah profil | Edit `ors-docker/config/ors-config.yml`, rebuild graph; sinkronkan `routingServers.ors` di `vroom-conf/config.yml` |
| Ubah perilaku optimasi | Edit `cliArgs` di `vroom-conf/config.yml` (`threads`, `explore`, `limit`, `timeout`) |
| Troubleshoot | `docker compose logs -f`, `ors-docker/logs/ors.log`, `vroom-conf/access.log` |

Catatan: `vroom-conf/vroom-conf.yml` dan direktori kosong `ors-docker/ors-conf/ors-config.yml/` **tidak dipakai** — jangan mengeditnya untuk mengubah perilaku service.
