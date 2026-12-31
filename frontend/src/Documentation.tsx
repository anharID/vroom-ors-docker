import { useEffect } from 'react'
import { CopyButton } from './JsonPanel'
import { expressFields, official, orsBase, orsGuides, taskFields, vehicleFields, vroomExamples, vroomUrl,
  type ApiGuide, type Example, type Field, type Source,
} from './docsContent'
import './documentation.css'

const sections = [
  ['Mulai', [['mulai', 'Panduan cepat'], ['batas', 'Status dan batas lokal']]],
  ['openrouteservice', orsGuides.map(({ id, title }) => [id, title])],
  ['VROOM', [
    ['optimasi', 'Optimasi kendaraan'],
    ['kendaraan', 'Kendaraan dan tugas'],
    ['opsi-vroom', 'Custom matrix dan opsi'],
    ['hasil-vroom', 'Membaca hasil optimasi'],
  ]],
  ['Bantuan', [['troubleshooting', 'Pemecahan masalah'], ['referensi', 'Sumber resmi']]],
] as const

function Sources({ items }: { items: readonly Source[] }) {
  return <ul className="docs-sources">
    {items.map(([name, href]) => <li key={href}><a href={href} target="_blank" rel="noreferrer">{name}<span aria-hidden="true"> ↗</span></a></li>)}
  </ul>
}

function Fields({ rows, title = 'Parameter' }: { rows: Field[]; title?: string }) {
  return <div className="table-scroll docs-table">
    <table>
      <thead><tr><th scope="col">{title}</th><th scope="col">Keterangan</th></tr></thead>
      <tbody>{rows.map(([name, meaning]) => <tr key={name}><th scope="row"><code>{name}</code></th><td>{meaning}</td></tr>)}</tbody>
    </table>
  </div>
}

function CodeExample({ title, text, note }: { title: string; text: string; note?: string }) {
  return <div className="docs-example">
    <div className="docs-example-header">
      <strong>{title}</strong>
      <CopyButton label="Salin contoh" text={text} />
    </div>
    <pre tabIndex={0}>{text}</pre>
    {note && <p className="docs-example-note">{note}</p>}
  </div>
}

function ExampleBlock({ example }: { example: Example }) {
  return <CodeExample title={example.title} text={JSON.stringify(example.body, null, 2)} note={example.note} />
}

function Endpoint({ method = 'POST', url }: { method?: 'GET' | 'POST'; url: string }) {
  return <p className="docs-endpoint"><strong>{method}</strong><code>{url}</code></p>
}

function OrsGuide({ guide }: { guide: ApiGuide }) {
  return <section id={guide.id} className="docs-section">
    <h2>{guide.title}</h2>
    <p>{guide.intro}</p>
    <Endpoint url={orsBase + guide.path} />
    <Fields rows={guide.fields} />
    {guide.examples.map((example) => <ExampleBlock key={example.title} example={example} />)}
    <h3>Membaca respons</h3>
    <p>{guide.response}</p>
    <Sources items={guide.sources} />
  </section>
}

export function Documentation() {
  useEffect(() => {
    const id = window.location.hash.slice(1)
    if (id) document.getElementById(id)?.scrollIntoView()
  }, [])

  return <main className="docs-page" aria-labelledby="docs-title">
    <div className="docs-layout">
      <aside className="docs-sidebar">
        <nav aria-label="Daftar isi dokumentasi">
          {sections.map(([name, links]) => <div className="docs-nav-group" key={name}>
            <p>{name}</p>
            <ul>{links.map(([id, title]) => <li key={id}><a href={'#' + id}>{title}</a></li>)}</ul>
          </div>)}
        </nav>
      </aside>
      <div className="docs-intro">
          <h1 id="docs-title">Dokumentasi ORS dan VROOM</h1>
        <p>Panduan menguji routing dan optimasi kendaraan pada stack lokal. Setiap contoh bisa disalin ke editor <strong>JSON</strong> di halaman <strong>Pengujian</strong>.</p>
      </div>
      <article className="docs-article">

        <section id="mulai" className="docs-section">
          <h2>Panduan cepat</h2>
          <p><strong>openrouteservice (ORS)</strong> menghitung jalur di jaringan jalan. <strong>VROOM</strong> memakai waktu tempuh dari ORS untuk membagi tugas ke kendaraan dan mencari urutan kunjungan.</p>
          <Fields title="Kebutuhan" rows={[
            ['Directions', 'Urutan waypoint sudah diketahui dan kamu ingin melihat jalur serta petunjuk belok.'],
            ['Matrix', 'Kamu ingin membandingkan jarak atau waktu dari beberapa sumber ke beberapa tujuan.'],
            ['Isochrones', 'Kamu ingin melihat area yang dapat dijangkau dari suatu lokasi.'],
            ['Snap', 'Kamu ingin memastikan sebuah koordinat dekat dengan jalan yang dapat dipakai.'],
            ['Export', 'Kamu ingin memeriksa bagian jaringan jalan dalam batas area tertentu.'],
            ['VROOM', 'Kamu punya daftar tugas, kendaraan, dan batas operasional, lalu ingin membuat rencana kunjungan.'],
          ]} />
          <ol>
            <li>Buka <strong>Pengujian</strong> dan tunggu indikator ORS menampilkan <strong>Graph siap</strong>.</li>
            <li>Pilih fitur, buka mode <strong>JSON</strong>, salin salah satu payload pada halaman ini, lalu klik <strong>Jalankan</strong>.</li>
            <li>Baca hasil di peta atau tabel. Tab <strong>Request</strong> dan <strong>Respons</strong> menampilkan struktur JSON, sedangkan <strong>Salin cURL</strong> membantu mengulang request dari terminal.</li>
          </ol>
          <p className="docs-note">Tulis koordinat sebagai <code>[longitude, latitude]</code>. Contoh Monas <code>[106.8272, -6.1754]</code>. Gunakan titik sebagai pemisah desimal. Durasi API menggunakan detik dan jarak biasanya meter, kecuali kamu memilih satuan lain pada endpoint yang mendukungnya.</p>
        </section>

        <section id="batas" className="docs-section">
          <h2>Status dan batas lokal</h2>
          <div className="docs-health">
            <Endpoint method="GET" url={orsBase + '/health'} />
            <Endpoint method="GET" url={orsBase + '/status'} />
            <Endpoint method="GET" url={vroomUrl + 'health'} />
          </div>
          <p>ORS Health menampilkan <code>ready</code> ketika graph siap. ORS Status menampilkan metadata seperti profil, versi engine, dan tanggal data graph. HTTP 200 dari VROOM Health berarti web server VROOM aktif. Jalankan contoh optimasi dengan koordinat untuk memastikan VROOM dapat menghubungi ORS.</p>
          <p>Di mode <code>local</code>, gunakan pemilih <strong>Backend</strong> di header. Opsi <strong>Server</strong> tersedia setelah kedua URL remote dikonfigurasi. Di mode <code>prod</code>, proxy menggunakan backend tetap sesuai konfigurasi. Status layanan, hasil, dan perintah cURL mengikuti backend yang digunakan.</p>
          <p>URL pada contoh menunjuk langsung ke port layanan lokal. Untuk request <code>POST</code> dari program lain, kirim body JSON dengan header <code>Content-Type: application/json</code>. Stack ini memakai profil <code>driving-car</code> dan endpoint lokal dapat dipakai tanpa API key.</p>
          <CodeExample title="Cek status dari terminal" text={
            'curl ' + orsBase + '/health\n' +
            'curl ' + orsBase + '/status\n' +
            'curl -i ' + vroomUrl + 'health'
          } />
          <CodeExample title="Kirim payload Directions dari terminal"
            text={'curl -H "Content-Type: application/json" --data-binary "@payload.json" ' + orsBase + '/directions/driving-car/geojson'}
            note="Simpan contoh payload Directions ke file payload.json sebelum menjalankan perintah ini." />
          <Fields title="Konfigurasi lokal" rows={[
            ['Directions', 'Hingga 50 waypoint dan batas radius snapping Directions 400 m.'],
            ['Matrix', 'Hingga 500 lokasi dan 150.000 sel. Jumlah sel = jumlah sumber × jumlah tujuan.'],
            ['Isochrones', 'Hingga lima jangkauan per titik pada konfigurasi ini. Form menyediakan maksimal dua titik pusat.'],
            ['VROOM Express', 'Batas 200 kendaraan, 1.000 lokasi tugas, body 1 MB, dan timeout layanan 300 detik. Pickup dan delivery pada shipment dihitung sebagai dua lokasi.'],
          ]} />
          <p>Cakupan titik mengikuti data OSM yang dimuat oleh graph aktif. Batas di atas mengikuti konfigurasi repo. Periksa kembali konfigurasi lokal jika kamu mengganti image atau graph.</p>
          <Sources items={[official.health, official.status, official.orsConfig, official.vroomDocker]} />
        </section>

        {orsGuides.map((guide) => <OrsGuide key={guide.id} guide={guide} />)}

        <section id="optimasi" className="docs-section">
          <h2>Optimasi kendaraan</h2>
          <p>Kirim daftar kendaraan dan tugas yang harus dikerjakan. VROOM mencari penugasan dan urutan kunjungan berdasarkan waktu tempuh, batas kapasitas, jam kerja, serta aturan lain di payload.</p>
          <Endpoint url={vroomUrl} />
          <Fields rows={[
            ['vehicles', 'Wajib. Minimal satu kendaraan. Gunakan profile driving-car.'],
            ['jobs, shipments', 'Sertakan minimal satu job atau shipment. Job adalah satu kunjungan, sedangkan shipment menghubungkan pengambilan dan pengantaran.'],
            ['matrices', 'Opsional. Waktu, jarak, atau biaya perjalanan yang sudah kamu hitung. Dikelompokkan per profil.'],
            ['options', 'Opsi HTTP VROOM Express. Gunakan g: true untuk meminta geometri rute.'],
          ]} />
          <ExampleBlock example={vroomExamples[0]} />
          <p>Untuk melihat beberapa kendaraan sekaligus, pilih <strong>VROOM Optimization</strong>, muat <strong>Preset Jakarta</strong>, lalu jalankan contoh tiga kendaraan dan 15 job.</p>
          <Sources items={[official.vroomInput, official.vroomExpress]} />
        </section>

        <section id="kendaraan" className="docs-section">
          <h2>Kendaraan dan tugas</h2>
          <h3>Kendaraan</h3>
          <Fields rows={vehicleFields} />
          <h3>Job dan shipment</h3>
          <Fields rows={taskFields} />
          <ul>
            <li>Untuk kapasitas dua dimensi, sepakati urutannya pada semua kendaraan dan tugas. Misalnya <code>capacity: [40, 200]</code> untuk 40 paket dan 200 kg, dengan <code>delivery: [2, 10]</code> untuk dua paket seberat 10 kg.</li>
            <li>Pakai basis waktu yang konsisten. Untuk waktu relatif terhadap tengah malam, <code>time_windows: [[32400, 39600]]</code> berarti layanan boleh mulai pukul 09.00–11.00. Gunakan timestamp Unix dalam detik jika jadwal perlu mengikuti tanggal tertentu.</li>
            <li>Tempatkan jam kerja, jendela layanan, dan durasi istirahat pada kendaraan atau tugas yang tepat. Kendaraan bisa tiba sebelum jendela layanan dan menunggu.</li>
          </ul>
          <ExampleBlock example={vroomExamples[1]} />
          <Sources items={[
            ['Skema kendaraan', official.vroom[1] + '#vehicles'],
            ['Skema job', official.vroom[1] + '#jobs'],
            ['Skema shipment', official.vroom[1] + '#shipments'],
            ['Aturan jendela waktu', official.vroom[1] + '#time-windows'],
          ]} />
        </section>

        <section id="opsi-vroom" className="docs-section">
          <h2>Custom matrix dan opsi</h2>
          <h3>Ganti biaya perjalanan</h3>
          <p>Gunakan matriks persegi per profil dengan nilai bilangan bulat nonnegatif. Nomor baris adalah titik asal dan nomor kolom adalah tujuan. Mulai indeks dari 0. Untuk profil <code>driving-car</code>, letakkan matriks di bawah <code>matrices["driving-car"]</code>.</p>
          <Fields rows={[
            ['durations', 'Waktu perjalanan dalam detik. Dipakai untuk menghitung jadwal dan memeriksa jendela waktu.'],
            ['distances', 'Jarak dalam meter. Sertakan durations jika memasukkan distances.'],
            ['costs', 'Biaya khusus untuk penilaian solusi. Cocok jika kamu punya model biaya sendiri dan pengaturan biaya kendaraan yang kompatibel.'],
          ]} />
          <ExampleBlock example={vroomExamples[2]} />
          <p>Permintaan geometri atau biaya per kilometer bisa membuat VROOM tetap memerlukan backend routing. Untuk menguji solver hanya dari tabel waktu, gunakan contoh di atas dan biarkan geometri nonaktif.</p>
          <h3>Opsi VROOM Express</h3>
          <Fields rows={expressFields} />
          <Sources items={[['Custom matrix VROOM', official.vroom[1] + '#matrices'], official.vroomExpress]} />
        </section>

        <section id="hasil-vroom" className="docs-section">
          <h2>Membaca hasil optimasi</h2>
          <Fields title="Field respons" rows={[
            ['code, error', 'Code 0 berarti solver berhasil. Code 1 menandakan error internal, 2 error input, dan 3 error routing. Error menyimpan pesan rinci.'],
            ['summary', 'Ringkasan solusi. Cek jumlah rute, jumlah tugas belum teralokasi, biaya, waktu perjalanan, layanan, dan waktu tunggu.'],
            ['routes[].vehicle, routes[].steps', 'ID kendaraan dan urutan kunjungannya. Step dapat berupa start, job, pickup, delivery, break, atau end.'],
            ['steps[].arrival, steps[].load', 'Estimasi tiba mengikuti basis waktu input. Load menunjukkan muatan setelah langkah tersebut jika kapasitas digunakan.'],
            ['routes[].geometry, routes[].distance', 'Geometry adalah encoded polyline ketika diminta. Distance berisi jarak dalam meter jika tersedia.'],
            ['unassigned, violations', 'Unassigned merinci tugas yang belum mendapat kendaraan. Violations menjelaskan aturan yang terlanggar dalam hasil pemeriksaan rute.'],
          ]} />
          <p className="docs-note">Selalu periksa <code>unassigned</code> walaupun <code>code</code> bernilai <code>0</code>. Sebuah solusi dapat berhasil dihitung dengan sebagian tugas belum teralokasi.</p>
          <Sources items={[official.vroomOutput]} />
        </section>

        <section id="troubleshooting" className="docs-section">
          <h2>Pemecahan masalah</h2>
          <Fields title="Gejala" rows={[
            ['ORS belum siap', 'Cek /health dan log ORS. Tunggu sampai graph selesai dimuat atau dibuat. Lihat /status untuk mengonfirmasi profil dan graph aktif.'],
            ['Titik tidak ditemukan', 'Periksa urutan longitude dan latitude, cakupan graph, dan kedekatan titik ke jalan. Jalankan Snap pada titik yang bermasalah.'],
            ['Matrix kosong pada satu pasangan', 'Periksa apakah kedua titik bisa dicapai oleh profil aktif. Coba Directions dari sumber ke tujuan dalam arah yang sama.'],
            ['Request terlalu besar', 'Periksa jumlah waypoint atau lokasi dan ukuran matriks sumber × tujuan. Untuk VROOM, periksa juga jumlah kendaraan, lokasi tugas, dan ukuran body.'],
            ['VROOM code 2', 'Periksa pesan error. Kesalahan yang umum meliputi profil kendaraan, ID ganda, dimensi kapasitas, atau skema waktu.'],
            ['VROOM code 3 atau proxy 502/504', 'Cek kesiapan ORS dan VROOM. Uji titik yang sama di Directions atau Matrix untuk memisahkan masalah data dari masalah koneksi.'],
            ['Tugas belum teralokasi', 'Periksa kapasitas, skills, jam kerja, durasi layanan, jendela waktu, dan apakah titiknya bisa dicapai. Coba longgarkan satu aturan per percobaan.'],
          ]} />
          <p>Pada ORS, baca isi <code>error.code</code> dan <code>error.message</code> selain status HTTP. Kode berbeda antar-endpoint. Sebagai contoh, kode Directions <code>2010</code> menunjukkan titik yang tidak ditemukan.</p>
          <CodeExample title="Lihat status container dan log layanan" text={'docker compose ps\ndocker compose logs --tail=50 ors-app vroom frontend'} />
          <Sources items={[official.errors, official.vroomOutput]} />
        </section>

        <section id="referensi" className="docs-section">
          <h2>Sumber resmi</h2>
          <p>Gunakan referensi ini untuk memeriksa tipe data, opsi lanjutan, dan perbedaan versi API. Contoh di halaman ini disesuaikan dengan stack lokal dan memakai koordinat Jakarta.</p>
          <Sources items={[official.ors, official.playground, official.orsConfig, official.vroom, official.vroomExpress, official.vroomDocker]} />
        </section>
      </article>
    </div>
  </main>
}

