import { exportPreset } from './model'

export type Source = readonly [label: string, href: string]
export type Field = readonly [name: string, description: string]
export type Example = { title: string; body: object; note?: string }
export type ApiGuide = {
  id: string
  title: string
  path: string
  intro: string
  fields: Field[]
  examples: Example[]
  response: string
  sources: Source[]
}

const orsDocs = 'https://giscience.github.io/openrouteservice/api-reference/'
const orsEndpoints = orsDocs + 'endpoints/'
const vroomDocs = 'https://github.com/VROOM-Project/vroom/blob/master/docs/API.md'

export const official = {
  ors: ['Referensi API ORS', orsEndpoints],
  orsConfig: ['Konfigurasi resmi ORS', 'https://giscience.github.io/openrouteservice/run-instance/configuration/'],
  health: ['ORS Health', orsEndpoints + 'health/'],
  status: ['ORS Status', orsEndpoints + 'status/'],
  errors: ['Daftar kode error ORS', orsDocs + 'error-codes'],
  playground: ['ORS API Playground dan skema parameter', 'https://playground.heigit.org/'],
  vroom: ['Referensi lengkap API VROOM', vroomDocs],
  vroomInput: ['Input VROOM', vroomDocs + '#input'],
  vroomOutput: ['Output dan kode error VROOM', vroomDocs + '#output'],
  vroomExpress: ['VROOM Express dan opsi HTTP', 'https://github.com/VROOM-Project/vroom-express#client-side'],
  vroomDocker: ['VROOM Docker', 'https://github.com/VROOM-Project/vroom-docker'],
} satisfies Record<string, Source>

const monas = [106.8272, -6.1754]
const kota = [106.8131, -6.1352]
const selatan = [106.8456, -6.2088]
const points = [monas, kota, selatan]
export const orsBase = 'http://localhost:8080/ors/v2'
export const vroomUrl = 'http://localhost:3000/'

export const orsGuides: ApiGuide[] = [
  {
    id: 'directions',
    title: 'Directions',
    path: '/directions/driving-car/geojson',
    intro: 'Hitung rute melalui titik yang sudah kamu urutkan. Cocok untuk melihat jalur di jalan, durasi, jarak, dan petunjuk belok.',
    fields: [
      ['coordinates', 'Wajib. Minimal dua koordinat dalam urutan kunjungan. Permintaan di stack ini dapat memuat hingga 50 titik.'],
      ['preference', 'Pilih recommended untuk rute rekomendasi, fastest untuk mengutamakan waktu, atau shortest untuk mengutamakan jarak.'],
      ['instructions, language', 'Aktifkan petunjuk belok dengan instructions. Pilihan bahasa yang didukung instance tersedia di Status.'],
      ['units, geometry, elevation', 'Atur satuan jarak dengan m, km, atau mi. Geometry mengatur penyertaan jalur. Elevation memberi komponen ketinggian jika data tersedia.'],
      ['radiuses', 'Radius pencarian jalan per titik dalam meter. Berguna ketika koordinat berdekatan dengan beberapa ruas jalan.'],
      ['alternative_routes, options', 'Minta beberapa alternatif atau gunakan opsi rute seperti avoid_features dan avoid_polygons. Dukungan bergantung pada profil dan konfigurasi.'],
    ],
    examples: [{
      title: 'Rute dengan tiga waypoint',
      body: { coordinates: points, preference: 'recommended', instructions: true, units: 'm' },
      note: 'Frontend menggunakan GeoJSON untuk menggambar garis. API langsung juga mendukung GET dengan parameter start dan end untuk rute dua titik. Pada API langsung, gunakan akhiran /json untuk respons JSON dengan polyline terenkode atau /gpx untuk file pertukaran GPS.',
    }],
    response: 'Pada GeoJSON, lihat features[].geometry untuk jalur dan features[].properties.summary untuk jarak serta durasi. Segments memecah rute antar-waypoint, dan steps berisi petunjuk belok.',
    sources: [
      ['Format request dan respons Directions', orsEndpoints + 'directions/requests-and-return-types'],
      ['Opsi routing Directions', orsEndpoints + 'directions/routing-options'],
    ],
  },
  {
    id: 'matrix',
    title: 'Matrix',
    path: '/matrix/driving-car',
    intro: 'Hitung tabel biaya perjalanan dari beberapa sumber ke beberapa tujuan. Contohnya, bandingkan waktu dari dua gudang ke semua pelanggan.',
    fields: [
      ['locations', 'Wajib. Daftar koordinat yang dipakai sebagai sumber, tujuan, atau keduanya.'],
      ['sources, destinations', 'Pilih indeks dari locations, dimulai dari 0. Hilangkan keduanya untuk semua ke semua, atau gunakan "all" untuk salah satunya.'],
      ['metrics, units', 'Minta duration, distance, atau keduanya. Durasi dalam detik. Units mengatur satuan matriks jarak.'],
      ['resolve_locations', 'Minta nama jalan untuk lokasi hasil pencocokan, ketika tersedia.'],
    ],
    examples: [{
      title: 'Dua sumber ke satu tujuan',
      body: { locations: points, sources: ['0', '1'], destinations: ['2'], metrics: ['duration', 'distance'], units: 'm' },
      note: 'Hasil contoh ini memiliki dua baris dan satu kolom. Arah perjalanan dapat mengubah nilainya, misalnya karena jalan satu arah.',
    }],
    response: 'Baca durations[baris][kolom] atau distances[baris][kolom]. Sel null berarti layanan tidak dapat menghitung pasangan tersebut. Sources dan destinations pada respons membantu mencocokkan urutan titik.',
    sources: [['Referensi Matrix ORS', orsEndpoints + 'matrix/']],
  },
  {
    id: 'isochrones',
    title: 'Isochrones',
    path: '/isochrones/driving-car',
    intro: 'Gambar area yang bisa dijangkau dari suatu titik dalam batas waktu atau jarak. Bisa digunakan untuk melihat cakupan layanan suatu depot.',
    fields: [
      ['locations, range', 'Wajib. Isi koordinat pusat dan daftar batas positif, misalnya [600, 1200] untuk 10 dan 20 menit.'],
      ['range_type', 'Gunakan time untuk detik atau distance untuk meter. Default-nya time.'],
      ['interval', 'Pecah batas maksimum menjadi beberapa tingkat dengan jarak antar-batas tetap. Jumlah hasil per pusat tetap mengikuti batas instance.'],
      ['location_type', 'Gunakan start untuk jangkauan berangkat dari titik atau destination untuk jangkauan menuju titik.'],
      ['smoothing, attributes', 'Atur tingkat penghalusan poligon, atau minta atribut seperti area jika didukung instance.'],
    ],
    examples: [{
      title: 'Area yang dicapai dalam 10 dan 20 menit',
      body: { locations: [monas], range: [600, 1200], range_type: 'time', location_type: 'start' },
    }],
    response: 'Setiap area muncul sebagai feature GeoJSON. Properties.value menyimpan batasnya, dan properties.group_index menunjukkan pusat yang bersangkutan jika ada beberapa titik.',
    sources: [
      ['Referensi Isochrones ORS', orsEndpoints + 'isochrones/'],
      ['Batas konfigurasi Isochrones', 'https://giscience.github.io/openrouteservice/run-instance/configuration/endpoints/isochrones'],
    ],
  },
  {
    id: 'snap',
    title: 'Snap',
    path: '/snap/driving-car/json',
    intro: 'Cari posisi terdekat pada jaringan jalan yang bisa digunakan oleh profil. Jalankan Snap untuk memeriksa titik sebelum menghitung rute atau optimasi.',
    fields: [
      ['locations', 'Wajib. Koordinat awal yang ingin diperiksa.'],
      ['radius', 'Radius pencarian dalam meter. Radius kecil cocok untuk validasi ketat. Perbesar jika titik berada sedikit jauh dari jalan.'],
    ],
    examples: [{ title: 'Periksa tiga titik dalam radius 100 meter', body: { locations: points, radius: 100 } }],
    response: 'Dalam JSON, hasil sejajar dengan urutan locations. Cocokkan location, name, dan snapped_distance dengan titik awal. Nilai null berarti tidak ada ruas yang cocok dalam radius. Titik di luar batas graph dapat memicu error untuk seluruh request.',
    sources: [['Referensi Snapping ORS', orsEndpoints + 'snapping/']],
  },
  {
    id: 'export',
    title: 'Export',
    path: '/export/driving-car',
    intro: 'Ambil bagian jaringan jalan dari graph ORS dalam sebuah kotak peta. Berguna untuk melihat simpul dan sambungan yang dipakai engine.',
    fields: [
      ['bbox', 'Wajib. Pasangan sudut barat daya dan timur laut, keduanya dalam [longitude, latitude]. Mulai dari area kecil karena respons dapat berukuran besar.'],
      ['id', 'Label opsional untuk mengenali request.'],
    ],
    examples: [{ title: 'Ekspor jaringan jalan di sekitar Kota Tua Jakarta', body: exportPreset }],
    response: 'Respons JSON memuat nodes untuk simpul dan edges untuk sambungan berarah. Tab Hasil menampilkan jumlahnya dan peta menampilkan pratinjau sambungan. ORS dapat mengembalikan HTTP 200 dengan peringatan dan data kosong jika bbox tidak berisi simpul.',
    sources: [['Referensi Export ORS', orsEndpoints + 'export/']],
  },
]

export const vroomExamples: Example[] = [
  {
    title: 'Pengiriman dari depot dengan kapasitas dan jam kerja',
    note: 'Kendaraan berangkat dan kembali ke depot. Kapasitas 3 paket cukup untuk kedua job. Waktu 28.800 berarti pukul 08.00 jika perencanaan dimulai dari tengah malam.',
    body: {
      vehicles: [{ id: 1, profile: 'driving-car', start: monas, end: monas, capacity: [3], skills: [1], time_window: [28800, 43200] }],
      jobs: [
        { id: 101, location: kota, delivery: [1], service: 240, skills: [1], time_windows: [[28800, 36000]] },
        { id: 102, location: selatan, delivery: [2], service: 300, priority: 50 },
      ],
      options: { g: true },
    },
  },
  {
    title: 'Shipment dari titik pengambilan ke penerima',
    note: 'Satu kendaraan mengambil dua paket di titik 201 lalu mengantarkannya ke titik 202.',
    body: {
      vehicles: [{ id: 1, profile: 'driving-car', start: monas, end: monas, capacity: [4] }],
      shipments: [{ amount: [2], pickup: { id: 201, location: kota, service: 120 }, delivery: { id: 202, location: selatan, service: 180 } }],
      options: { g: true },
    },
  },
  {
    title: 'Custom matrix tanpa koordinat',
    note: 'Indeks 0 adalah depot. Indeks 1 dan 2 adalah lokasi job. Contoh ini memakai waktu tempuh yang kamu tentukan sendiri, tanpa meminta geometri. Peta memerlukan koordinat untuk menampilkan titik.',
    body: {
      vehicles: [{ id: 1, profile: 'driving-car', start_index: 0, end_index: 0 }],
      jobs: [{ id: 101, location_index: 1 }, { id: 102, location_index: 2 }],
      matrices: { 'driving-car': { durations: [[0, 420, 600], [480, 0, 330], [610, 350, 0]] } },
    },
  },
]

export const vehicleFields: Field[] = [
  ['id, profile', 'Gunakan ID bilangan bulat yang unik per kendaraan. Isi profile dengan driving-car untuk stack ini.'],
  ['start, end', 'Tentukan minimal salah satu: koordinat awal atau akhir. Isi keduanya dengan titik yang sama untuk kembali ke depot. Jika end dihilangkan, rute berakhir pada kunjungan terakhir.'],
  ['capacity, skills', 'Capacity memuat batas untuk setiap ukuran muatan. Skills memuat daftar kemampuan kendaraan.'],
  ['time_window, breaks', 'Jam kerja kendaraan berupa satu pasangan [awal, akhir]. Setiap istirahat memiliki id, time_windows, dan durasi service dalam detik.'],
  ['max_tasks, max_travel_time, max_distance', 'Batasi jumlah tugas, waktu perjalanan dalam detik, atau jarak tempuh dalam meter per kendaraan.'],
  ['speed_factor, costs', 'Ubah estimasi waktu tempuh dengan speed_factor. Gunakan costs untuk memberi bobot pada biaya tetap, waktu, atau jarak.'],
  ['type, steps', 'Type dapat dipakai untuk membedakan waktu layanan menurut jenis kendaraan. Steps memasukkan urutan rute yang telah disusun untuk solusi awal atau mode pemeriksaan.'],
  ['start_index, end_index', 'Gunakan indeks awal dan akhir jika kendaraan memakai custom matrix.'],
]

export const taskFields: Field[] = [
  ['jobs', 'Kunjungan pada satu lokasi. Setiap job punya id unik dan location, atau location_index jika menggunakan custom matrix.'],
  ['shipments', 'Pasangan pickup dan delivery yang dikerjakan kendaraan yang sama. Setiap titik memiliki id dan lokasi. Amount adalah muatan yang berpindah di antara keduanya.'],
  ['delivery, pickup, amount', 'Delivery dan pickup adalah vektor muatan untuk satu job. Gunakan amount pada shipment. Urutan satuan harus sama dengan capacity.'],
  ['setup, service', 'Setup adalah waktu persiapan di lokasi, sedangkan service adalah durasi pengerjaan tugas. Keduanya dalam detik.'],
  ['setup_per_type, service_per_type', 'Ganti durasi persiapan atau layanan untuk tipe kendaraan tertentu, bila didukung versi solver.'],
  ['time_windows', 'Daftar pasangan [awal, akhir] yang membatasi kapan layanan boleh dimulai. Kendaraan bisa menunggu jika tiba terlalu cepat.'],
  ['skills, priority', 'Kendaraan harus memiliki semua skills wajib untuk tugas. Priority 0–100 membantu memilih tugas yang didahulukan jika kapasitas atau waktu terbatas.'],
]

export const expressFields: Field[] = [
  ['options.g', 'Minta geometri jalan dalam bentuk encoded polyline pada setiap rute. Aktif pada form frontend.'],
  ['options.c', 'Mode pemeriksaan rute yang ditentukan lewat vehicles[].steps. Hasil dapat memuat violations.'],
  ['options.t, options.x, options.l', 'Jumlah thread, tingkat eksplorasi, dan batas waktu pencarian solusi (detik). Penggunaan mengikuti opsi yang diizinkan oleh konfigurasi server.'],
]

