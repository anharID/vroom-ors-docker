# ORS + VROOM — Stack Routing Self-Hosted

Repositori deployment (bukan source code) untuk menjalankan stack routing lokal berbasis Docker Compose:

- **[openrouteservice (ORS)](https://openrouteservice.org/)** — routing engine di atas data OpenStreetMap (directions, matrix, isochrones, snap, dll.).
- **[VROOM](https://github.com/VROOM-Project/vroom-docker)** — optimizer vehicle routing problem (VRP) yang memakai ORS sebagai backend matriks jarak/waktu.

Dokumentasi teknis lengkap: **[project_overview.md](project_overview.md)** · Dokumentasi API: **[.documentations/api.md](.documentations/api.md)** · Panduan konfigurasi: **[.documentations/konfigurasi.md](.documentations/konfigurasi.md)**.

## Prasyarat

- Docker Engine + Docker Compose v2
- RAM ≥ ~6 GB (heap ORS sendiri hingga 4 GB) dan disk ≥ ~3 GB (PBF + graph + cache elevasi)
- Extract OSM `.osm.pbf` sudah tersedia di `ors-docker/` (saat ini: `java-latest.osm.pbf`, ~845 MB)

## Menjalankan

```bash
docker compose up -d
```

> **Cold start:** jika `ors-docker/graphs/driving-car/` belum berisi graph lengkap, ORS akan membangun graph dulu (~12–15 menit untuk PBF ~845 MB). Selama itu ORS dan VROOM belum bisa melayani request.

Cek kesiapan:

```bash
curl http://localhost:8080/ors/v2/health   # ORS
curl http://localhost:3000/health        # VROOM
```

Menghentikan:

```bash
docker compose down
```

> Jangan gunakan `up --build` / `docker compose build` — section `build` di compose merujuk ke Dockerfile upstream yang tidak ada di repo ini.

## Endpoint

| Service | URL | Keterangan |
|---|---|---|
| ORS API | `http://localhost:8080/ors/v2/...` | Directions, matrix, isochrones, dll. (profil aktif: `driving-car`) |
| ORS monitoring | `http://localhost:9001` | Port manajemen opsional |
| VROOM API | `http://localhost:3000/` | `POST /` dengan payload JSON VROOM |

Kedua API **tanpa autentikasi/TLS** — batasi akses di lapisan network/firewall.

## Struktur Singkat

```
ors/
├── docker-compose.yml        # Definisi service, port, env, network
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
