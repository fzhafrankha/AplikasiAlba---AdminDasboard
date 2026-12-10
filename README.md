# Trevora Admin Dashboard

Dashboard web untuk tim admin Trevora (Traveller Assistant System). Pemakainya punya lima sub-role admin (`super_admin`, `finance`, `support`, `content`, `ops`) dan dashboard ini menutup seluruh area admin di backend: verifikasi pembayaran, refund, payout, revenue, rekening platform, pengguna, verifikasi dan komisi tour guide, jadwal tour, booking, dokumen, chat dukungan, broadcast, katalog (negara, destinasi, tempat, pola keramaian), data visa, pengaturan, dan audit log. Aplikasinya berbahasa Indonesia, memakai Next.js (App Router) dan berjalan di Cloudflare Workers lewat adapter OpenNext. Backend-nya adalah repo `AplikasiAlba-Backend` (Go); desain lengkap ada di `docs/superpowers/specs/2026-12-09-admin-dashboard-design.md`.

## Arsitektur singkat

- **Next.js App Router dengan BFF.** Browser tidak pernah memanggil backend untuk REST. Semua panggilan lewat route handler Next.js: `/api/auth/*` (login, MFA, refresh, logout, session) dan satu catch-all `/api/bff/[...path]` yang meneruskan ke `TREVORA_API_BASE_URL`. Satu-satunya koneksi langsung browser ke backend adalah WebSocket chat dukungan (memakai ticket sekali pakai) dan PUT file ke storage lewat URL presigned.
- **Sesi di cookie, bukan di JavaScript.** Cookie `trevora_at` (access token), `trevora_rt` (refresh token) dan `trevora_mfa` (token MFA 5 menit) semuanya `HttpOnly`, `SameSite=Strict`, dan `Secure` kecuali di `http://localhost`. `trevora_rt` dan `trevora_mfa` hanya dikirim ke path `/api/auth`. Cookie keempat, `trevora_exp`, tidak `HttpOnly`: isinya hanya waktu kedaluwarsa access token (epoch detik) supaya browser tahu kapan harus refresh. `trevora_at`, `trevora_rt` dan `trevora_exp` berumur sepanjang refresh token, sehingga access token yang sudah kedaluwarsa tetap sampai ke backend dan dijawab `INVALID_TOKEN` (pemicu refresh).
- **Refresh dikendalikan browser.** BFF tidak pernah me-refresh sendiri. Browser punya satu gerbang refresh (`src/lib/refresh.ts`): timer proaktif berdasarkan `trevora_exp`, dan satu kali refresh lalu retry saat ada `401 INVALID_TOKEN`. Karena refresh token sekali pakai, refresh diserialkan antar tab dengan `navigator.locks` dan memakai `POST /api/auth/refresh`. `TOKEN_REVOKED` atau `INVALID_REFRESH_TOKEN` menghapus cookie dan mengarahkan ke `/login`.
- **Config dipisah dua.** `src/config/public.ts` (`publicConfig`) statis dan aman diimpor klien: ukuran halaman, interval polling (30 detik), toleransi refresh, aturan mata uang, nama cookie, URL WebSocket. `src/config/server.ts` (`getServerConfig()`) berisi URL backend, secret BFF dan daftar putih path; dibaca malas saat request pertama (di Workers variabel lingkungan baru ada saat runtime), divalidasi zod, dan di-memoize hanya bila valid.
- **Folder per fitur dan registri.** Setiap area ada di `src/features/<area>/` (komponen, query, skema zod, konstanta, `manifest.ts`) dan rutenya di `src/app/(dashboard)/<area>/`. `src/features/registry.ts` mendaftarkan 17 manifest (label, rute, grup menu, permission). Layout dashboard memasang gerbang area: path dicocokkan ke manifest (huruf dinormalisasi, `//payments` dan `/%70ayments` tidak lolos) dan admin tanpa permission melihat "Tidak punya akses"; path yang tidak punya manifest ditolak (fail closed). Menambah area baru = buat `manifest.ts`, daftarkan di `registry.ts`, tambahkan rute.
- **Aturan beku.** Fondasi (`src/config`, `src/lib`, `src/components`, `src/server`, `src/app/api`, registri, fitur auth) dibekukan setelah Tahap 1 dan perubahannya harus lewat satu commit terpusat. Aturan untuk kode area (kunci query `["admin", "<area>", ...]`, data sebelum error, `rowKey` wajib di `DataTable`, `SensitiveReveal` dengan `resetKey`, semua mutasi lewat `useSubmitOnce`, semua uang lewat `<Money>`) ada di [`docs/frozen.md`](docs/frozen.md).
- **Konvensi data sensitif dan uang.** Data sensitif (rekening refund, bukti transfer, KYC, dokumen) tidak diambil otomatis saat daftar dimuat; dibuka lewat tombol eksplisit (`SensitiveReveal`), query sensitif memakai `gcTime: 0`, respons BFF selalu `Cache-Control: no-store`. Nominal uang berupa string desimal, dirender per mata uang dan tidak pernah dijumlahkan lintas mata uang.

## Prasyarat

- Node.js 24 dan npm (versi yang dipakai selama pengembangan; `@types/node` ^24).
- Untuk menjalankan backend lokal lewat `scripts/dev-backend.sh`: DBngin dengan engine MySQL (port 3306) dan Redis (port 6379) yang sudah berjalan, toolchain Go, `brew install seaweedfs mysql-client@8.4`, serta `nc`, `curl` dan `openssl`. Repo backend diharapkan ada di `../AplikasiAlba-Backend` (atau set `TREVORA_BACKEND_DIR`).
- Untuk deploy: akun Cloudflare dan `wrangler` (sudah ada di devDependencies; jalankan lewat `npx wrangler`).

## Menjalankan secara lokal

1. Nyalakan MySQL dan Redis di DBngin.
2. Jalankan backend lokal: `scripts/dev-backend.sh start`. Skrip ini idempotent: membuat database dan user `trevora`, menjalankan SeaweedFS S3 di `:9000` (bucket `trevora`), membangun backend ke `.seed/`, menjalankan migrasi, lalu menjalankan API di `:8080`. Skrip juga membuat secret backend di `.seed/backend.env` dan, bila `TREVORA_BFF_SHARED_SECRET` belum ada, menuliskannya ke `.dev.vars` (nilainya sama dengan `BFF_SHARED_SECRET` backend). CORS backend diset untuk `http://localhost:3000` dan `http://localhost:8787`. Subperintah lain: `status` dan `stop`. Bila root MySQL punya password, set `MYSQL_ROOT_PASSWORD`.
3. Isi data uji: `node scripts/seed.mjs` (atau `npm run seed`). Idempotent. Membuat lima admin (satu per sub-role) dengan TOTP yang sudah didaftarkan, satu traveller, satu guide terverifikasi, satu rekening bank, satu destinasi dan jadwal tour, dan satu pembayaran berstatus `submitted`. Hasilnya disimpan di `.seed/state.json` (tidak masuk git). Jangan arahkan `TREVORA_API_BASE_URL` ke backend non-lokal saat menjalankan seed: skrip ini membuat akun dengan kata sandi yang mudah ditebak dan tidak punya pengaman untuk itu.
4. Siapkan `.dev.vars`. Bila langkah 2 belum membuatnya, salin dari contoh dan isi secret dengan nilai yang sama dengan `BFF_SHARED_SECRET` backend (minimal 32 karakter): `cp .dev.vars.example .dev.vars`.
5. `npm install`, lalu `npm run dev`. Buka `http://localhost:3000` (gunakan `localhost`, bukan `127.0.0.1`; lihat Pemecahan masalah).

Akun uji (email saja; kata sandi dan rahasia TOTP ada di `.seed/state.json` dan didefinisikan di `scripts/seed.mjs`): `super-admin@trevora.test`, `finance@trevora.test`, `support@trevora.test`, `content@trevora.test`, `ops@trevora.test`, `traveller@trevora.test`, `guide@trevora.test`. Kode TOTP admin dihitung dari rahasianya:

```sh
node --input-type=module -e "import {totp} from './scripts/totp.mjs'; import {readFileSync} from 'node:fs'; const s=JSON.parse(readFileSync('.seed/state.json','utf8')); console.log(totp(s.admins.finance.totpSecret))"
```

Catatan runtime:

- **Obscura (browser uji MCP) tidak meng-hydrate bundle `next dev`.** Tombol submit lalu melakukan GET native. Untuk uji browser pakai build produksi: `npm run build && npx next start -p 3000`. Server Node itu tetap membaca `.dev.vars` dan `wrangler.jsonc` lewat `initOpenNextCloudflareForDev` di `next.config.ts` (pada server `next start` yang dipakai QA, variabel `TREVORA_*` tidak ada di environment proses).
- **Build Workers lokal (workerd)**: `npm run preview` (`opennextjs-cloudflare build && opennextjs-cloudflare preview`) menjalankan `wrangler dev` di `http://localhost:8787`, dengan variabel dari `.dev.vars`. Ini gerbang akhir yang dipakai tiap tahap karena perilaku cookie dan `fetch` bisa berbeda dari Node.
- Jangan menjalankan `npm run build`, `npm run preview` dan `npm run dev` bersamaan: ketiganya berbagi `.next`/`.open-next` dan port 3000/8787. Port 3000 dan 8787 juga berbagi cookie karena host-nya sama (`localhost`).
- Upload langsung ke storage lokal (SeaweedFS) kemungkinan ditolak CORS dari browser; UI menampilkan pesan gagal yang jelas. Hal ini tidak diverifikasi di browser.

## Pengujian

- `npm run typecheck` (`tsc --noEmit`), `npm run lint` (`eslint`), `npx vitest run` (atau `npm test`). Saat dokumen ini ditulis: 1019 tes di 58 berkas lulus. `npm run test:scripts` menjalankan tes skrip TOTP (`node --test scripts/*.test.mjs`; di Node 24 jangan pakai `node --test scripts/`).
- **Skenario e2e** ada sebagai dokumen langkah demi langkah di `e2e/<area>.md` (satu per area, ditambah `e2e/auth.md`), dijalankan manual atau oleh agen QA dengan Obscura terhadap build produksi atau preview, dengan backend lokal dan data seed. Obscura harus dijalankan dengan `--allow-private-network` (atau `OBSCURA_ALLOW_PRIVATE_NETWORK=1`) agar bisa membuka localhost; lihat `docs/obscura-findings.md` untuk keterbatasannya (tidak ada emulasi viewport, jar cookie satu per nama host, buffer jaringan/console kumulatif).
- **Akun e2e** adalah akun seed di atas. **Anggaran MFA**: backend membatasi verifikasi MFA 5 kali per 5 menit per admin dan menghitung semua percobaan (juga yang berhasil), dan kode TOTP yang sama tidak bisa dipakai ulang dalam 90 detik. Pakai satu admin berbeda per skenario atau tunggu jendela 30 detik berikutnya. Detail ada di bagian awal `e2e/auth.md`.
- Beberapa dokumen e2e mengandaikan jumlah data absolut dari seed. Urutan yang dipakai saat QA: `overview`, `payments`, `revenue`, lalu `bank-accounts`, `users`, `guides`, `schedules`, `bookings`, `documents`, `support`, `broadcasts`, `settings`, `audit`, `catalog`, `visa`, dan terakhir `refunds` dan `payouts` (keduanya membuat pembayaran `paid` dan refund `pending` yang mengubah hitungan di halaman lain).

## Variabel lingkungan

| Nama | Jenis | Dibaca di | Default | Keterangan |
|------|-------|-----------|---------|------------|
| `TREVORA_API_BASE_URL` | variabel server | `src/config/server.ts` | tidak ada di kode; `wrangler.jsonc` berisi placeholder `https://CHANGE-ME.invalid/api/v1` | URL dasar API backend termasuk `/api/v1`. Wajib URL valid. **Nilai yang di-commit adalah placeholder**: host berakhiran `.invalid` ditolak saat runtime dengan pesan "TREVORA_API_BASE_URL belum diatur". Lokal: `.dev.vars` menimpa nilai `wrangler.jsonc` (`next dev`, `next start`, `npm run preview`). Produksi: ganti di `wrangler.jsonc`. |
| `TREVORA_BFF_SHARED_SECRET` | secret server | `src/config/server.ts` | tidak ada | Minimal 32 karakter. Sama persis dengan `BFF_SHARED_SECRET` di backend (backend juga mewajibkan minimal 32 byte). Lokal: `.dev.vars`. Produksi: `wrangler secret put`. |
| `NEXT_PUBLIC_TREVORA_WS_URL` | publik, **waktu build** | `src/config/public.ts` | `ws://localhost:8080/api/v1/ws` | URL WebSocket chat dukungan, dibuka browser langsung ke backend. Produksi harus `wss://`. |
| `NEXT_PUBLIC_TREVORA_STORAGE_PUBLIC_URL` | publik, **waktu build** | `src/features/catalog/constants.ts` | `http://localhost:9000/trevora` | Basis URL publik storage; harus sama dengan `R2_PUBLIC_BASE_URL` backend. Dipakai untuk membentuk URL foto katalog yang tersimpan. |

Catatan:

- Variabel `NEXT_PUBLIC_*` ditanam ke bundle saat build. Mengubahnya di `wrangler.jsonc` atau di dashboard Cloudflare setelah build tidak berpengaruh; harus ada di environment shell saat `npm run deploy` (atau saat `npm run build`/`npm run preview`).
- Unggah foto katalog menolak berjalan (sebelum presign, supaya tidak ada objek yatim) bila basis storage tidak bisa di-parse atau bukan http(s), bila `http:` di halaman `https:`, atau bila host-nya localhost sedangkan halaman bukan localhost. Aturan ini hanya untuk foto katalog; bukti refund dan lampiran chat tidak memakai URL publik.
- Variabel sisi backend yang harus selaras: `BFF_SHARED_SECRET`, `CORS_ALLOWED_ORIGINS` (daftar origin yang dicocokkan persis, juga untuk handshake WebSocket) dan `R2_PUBLIC_BASE_URL`.

## Deploy ke Cloudflare Workers

Urutan berikut belum pernah dijalankan terhadap akun Cloudflare sungguhan; yang sudah diuji adalah build dan preview workerd lokal.

1. `npx wrangler login`.
2. **Ubah `TREVORA_API_BASE_URL` di `wrangler.jsonc` ke URL backend produksi** (`https://.../api/v1`). Nilai yang ter-commit adalah placeholder `https://CHANGE-ME.invalid/api/v1`; bila terlupa, BFF menolak host `.invalid` dan semua panggilan BFF di produksi gagal dengan `500 INTERNAL_ERROR` (log Worker: "TREVORA_API_BASE_URL belum diatur").
3. Pasang secret: `npx wrangler secret put TREVORA_BFF_SHARED_SECRET`, dengan nilai yang sama dengan `BFF_SHARED_SECRET` di backend. Tanpa secret yang valid, BFF menjawab `500 INTERNAL_ERROR`.
4. Set variabel publik **sebelum** build, di shell yang sama:
   ```sh
   NEXT_PUBLIC_TREVORA_WS_URL=wss://api.contoh.com/api/v1/ws \
   NEXT_PUBLIC_TREVORA_STORAGE_PUBLIC_URL=https://files.contoh.com \
   npm run deploy
   ```
   `npm run deploy` menjalankan `opennextjs-cloudflare build && opennextjs-cloudflare deploy`.
5. Daftarkan origin dashboard di backend: tambahkan ke `CORS_ALLOWED_ORIGINS` persis seperti yang dibuka browser (skema + host, tanpa garis miring akhir). Ini yang membuat WebSocket chat bisa tersambung; REST lewat BFF tidak butuh CORS karena server-ke-server.
6. Atur CORS bucket R2/S3: izinkan metode `PUT` dari origin dashboard, dengan header `Content-Type`. Upload bukti refund, foto katalog dan lampiran chat memakai presigned PUT langsung dari browser. Tanpa ini upload gagal dengan pesan "mungkin diblokir CORS".
7. Domain kustom: tambahkan ke `wrangler.jsonc` `"routes": [{ "pattern": "admin.contoh.com", "custom_domain": true }]` lalu deploy ulang, dan daftarkan origin barunya di `CORS_ALLOWED_ORIGINS`. Pengecekan Origin di BFF membandingkan host+port header `Origin` dengan host request; ini hanya diverifikasi di localhost (workerd), belum di balik domain kustom.
8. Rollback: `npx wrangler deployments list` (atau `npx wrangler versions list`) untuk melihat versi, lalu `npx wrangler rollback [version-id]`. Karena `NEXT_PUBLIC_*` ikut tertanam di bundle, rollback mengembalikan bundle beserta nilainya.

## Catatan keamanan

- **Yang dilakukan BFF** (`src/server/bff/forward.ts`): hanya meneruskan path yang cocok dengan daftar putih (`admin/**`, `me`, `uploads/presign`, `bookings/{id}` dan `bookings/{id}/cancel`, `tour-schedules/**`, `trips/{id}`, `tour-guides`, `visa-requirements`, pembacaan katalog `countries`/`destinations`/`tourist-places`, `chat-rooms/**` dan `ws/ticket`); selain itu `404 ROUTE_NOT_FOUND`. `auth/*` sengaja tidak masuk daftar karena punya route sendiri. Path dinormalisasi: didekode sekali, dan ditolak bila berisi segmen kosong, `.`, `..`, `%` sisa (encoding ganda), backslash atau karakter kontrol.
- **Cek Origin** pada setiap metode selain GET/HEAD (BFF dan route auth): header `Origin` wajib ada dan host+port-nya sama dengan host request, kalau tidak `403 BAD_ORIGIN`. Cookie `SameSite=Strict` adalah lapisan kedua.
- Header dari klien dibuang kecuali `content-type` dan `idempotency-key`; header `X-Trevora-*` dari klien selalu dibuang. BFF menambah `X-Trevora-BFF-Secret`, `X-Trevora-Client-IP` (dari `CF-Connecting-IP`; `X-Forwarded-For` hanya cadangan untuk lokal) dan `X-Trevora-Client-UA`, agar audit log backend mencatat IP admin yang sebenarnya. Header `Set-Cookie` dari backend tidak pernah diteruskan.
- Token tidak pernah ada di body respons maupun di JavaScript browser. Route `/api/auth/login` hanya menyimpan `mfa_token` ke cookie `trevora_mfa`; akun non-admin yang mendapat token dari backend ditolak (`NOT_ADMIN`) dan tokennya dibuang.
- **Mengapa tidak ada `middleware.ts`/`proxy.ts`:** dukungan middleware Node di adapter OpenNext Cloudflare masih eksperimental. Semua logika sesi ada di route handler, dan pembatasan akses dilakukan dua kali: gerbang permission di klien (hanya UX) dan, yang sebenarnya menentukan, pemeriksaan permission di backend pada setiap endpoint admin.
- Belum ada Content-Security-Policy. Bila ditambahkan nanti, `connect-src` harus memuat origin storage (PUT presigned) dan origin WebSocket.

## 17 area

Kolom "Sub-role" diturunkan dari matriks `RolePermissions` backend (`internal/platform/authn/permissions.go`). `super_admin` memiliki semua permission.

| Area | Rute | Permission untuk membuka | Sub-role yang melihat | Catatan |
|------|------|--------------------------|-----------------------|---------|
| Ringkasan | `/overview` | semua admin | semua | Kartu antrean, pendapatan bulan ini per mata uang, aktivitas 24 jam; polling 30 detik. Backend memberi data ini ke semua admin, termasuk `content`. |
| Pembayaran | `/payments`, `/payments/[id]` | `payments.read` (aksi: `payments.write`) | super_admin, finance, support | Antrean verifikasi, bukti transfer dibuka lewat klik, approve/reject/refund langsung. Aksi tulis hanya super_admin dan finance. |
| Rekening Bank | `/bank-accounts` | `bank_accounts.write` | super_admin, finance | Rekening tujuan transfer traveller. |
| Pengembalian Dana | `/refunds` | `refunds.write` | super_admin, finance | Daftar dan selesaikan refund, unggah bukti. Setiap pemuatan daftar mendekripsi rekening (batasan backend). |
| Pencairan Dana | `/payouts` | `payouts.write` | super_admin, finance | Saldo tersedia, buat payout, tandai dibayar, batalkan. |
| Pendapatan | `/revenue` | `revenue.read` | super_admin, finance | Per mata uang, per tour, per guide. Filter guide/destinasi berupa input UUID. |
| Pengguna | `/users`, `/users/[id]` | `users.read` (tulis: `users.write` atau `admins.manage`) | super_admin, finance, support, ops | Pembuatan pengguna/admin, status, peran, sub-role admin (`admins.manage`, hanya super_admin), aktivitas. |
| Tour Guide | `/guides` | `guides.read` (verifikasi: `guides.verify`; komisi: `guides.commission`) | super_admin, finance, support, ops | Detail berupa panel di halaman (tidak ada `/guides/[id]`). KYC dibuka lewat klik dan diaudit. |
| Jadwal Tour | `/schedules`, `/schedules/[id]` | `schedules.read` (tulis: `schedules.write`) | semua sub-role | Tulis hanya super_admin dan ops. |
| Pemesanan | `/bookings`, `/bookings/[id]` | `bookings.read` (batalkan: `bookings.cancel`) | super_admin, finance, support, ops | Pembatalan wajib alasan; refund 100% secara default oleh admin. |
| Dokumen | `/documents` | `documents.read` (tinjau: `documents.review`) | super_admin, support, ops | Master-detail di halaman (tidak ada `/documents/[id]`). |
| Dukungan Chat | `/support` | `support.chat` | super_admin, support | Inbox dan percakapan via WebSocket langsung ke backend. |
| Broadcast | `/broadcasts` | `broadcasts.write` | super_admin, ops | Pratinjau penerima, konfirmasi, riwayat dengan polling status. |
| Katalog | `/catalog` | `catalog.write` | super_admin, content | Negara, destinasi, tempat, pola keramaian, unggah foto. |
| Visa | `/visa` | `visa.read` (ubah: `visa.write`) | super_admin, content | Data persyaratan visa dengan sumber resmi `https`. |
| Pengaturan | `/settings` | semua admin (ubah: `settings.write`) | semua melihat; hanya super_admin mengubah | Komisi default, kebijakan refund, mata uang, masa tahan booking. |
| Log Audit | `/audit` | `audit.read` | super_admin | Filter aktor, aksi, tanggal. |

## Keterbatasan dan tindak lanjut

- Pemilih audiens broadcast (negara, jadwal, destinasi) masih input UUID. Aturan allowlist BFF untuk `countries`/`destinations` sudah ada, sehingga pemilih bisa ditambahkan nanti.
- Tidak ada rute `/guides/[id]` dan `/documents/[id]`; keduanya memakai panel pada halaman daftar. Rute `[id]` ada untuk pembayaran, booking, jadwal dan pengguna.
- Daftar refund mendekripsi rekening untuk setiap baris dan menulis audit setiap kali dimuat; ini keterbatasan backend dan dashboard hanya memitigasinya.
- Chat dukungan: belum ada tanda sudah dibaca, indikator mengetik, maupun memulai percakapan dari admin. Saat soket terbuka inbox tidak polling dan tidak ada event untuk room yang ditangani admin lain; perubahan terlihat lewat "Muat ulang" atau saat reconnect. `NEXT_PUBLIC_TREVORA_WS_URL` diperiksa sebelum tiket diminta: URL kosong, bukan `ws:`/`wss:`, host localhost pada halaman yang bukan localhost, atau `ws:` pada halaman `https:` ditolak dan chat menampilkan "Chat realtime tidak dikonfigurasi" (inbox tetap polling).
- Editor pola keramaian selalu mulai kosong karena backend tidak mengembalikan set tersimpan.
- Tabel revenue per tour/guide dipotong 50 baris global oleh backend; dashboard hanya memberi peringatan.
- Tata letak lebar ponsel dinilai dari kelas Tailwind dan tangkapan layar, belum diukur di browser dengan viewport nyata (Obscura tidak mengemulasi viewport). Browser nyata untuk upload ke storage dan WebSocket belum diuji.
- Keterbatasan Obscura (lihat `docs/obscura-findings.md`): tidak men-hydrate `next dev`, host localhost diblokir kecuali dengan `--allow-private-network`, satu browser bersama untuk semua agen.
- Sebagian refresh antar tab bergantung pada `navigator.locks`, yang hanya ada di konteks aman (HTTPS atau localhost); pada HTTP non-localhost dua tab bisa menggandakan refresh.

## Pemecahan masalah

- **`TOO_MANY_MFA_ATTEMPTS` (429) setelah beberapa kali login.** Batas backend: 5 verifikasi per 5 menit per admin, dan semua percobaan dihitung, juga yang berhasil dan yang ditolak karena kode sama dipakai ulang dalam 90 detik. Tunggu 5 menit. Di lingkungan lokal, penghitungnya bisa dihapus dari Redis: `redis-cli DEL rl:mfa:<id-user-admin>`. Login memiliki batas sendiri: `TOO_MANY_LOGIN_ATTEMPTS`, 10 percobaan per 15 menit per email/nomor.
- **`TOKEN_REVOKED` atau terlempar ke `/login` berulang.** Token dicabut backend saat peran/status admin berubah, kata sandi diganti, logout semua perangkat, atau saat pemakaian ulang refresh token terdeteksi (mis. respons refresh hilang di tengah jalan). Dashboard otomatis menghapus cookie dan membuka `/login`. Bila berulang tepat setelah login, hapus cookie `localhost` (port 3000 dan 8787 berbagi jar cookie) dan pastikan tidak ada dua tab di port berbeda yang me-refresh bersamaan.
- **`403 BAD_ORIGIN`.** Header `Origin` tidak sama dengan host request. Pakai satu nama host secara konsisten (`localhost`, bukan `127.0.0.1`), dan jangan biarkan proksi mengubah header `Host`. Di `http://127.0.0.1` cookie juga tetap ditandai `Secure` sehingga Safari membuangnya; `Secure` hanya dilepas untuk `http://localhost`.
- **`500 INTERNAL_ERROR` di semua panggilan BFF.** Konfigurasi server tidak valid: `TREVORA_BFF_SHARED_SECRET` kosong atau kurang dari 32 karakter, atau `TREVORA_API_BASE_URL` bukan URL / masih placeholder `*.invalid`. **`502 BACKEND_UNAVAILABLE`:** backend tidak terjangkau (di produksi: periksa apakah `TREVORA_API_BASE_URL` di `wrangler.jsonc` menunjuk ke backend yang benar).
- **Chat dukungan terus "menyambung" / WebSocket gagal.** Handshake yang ditolak hanya tampak di browser sebagai penutupan 1006. Periksa: origin dashboard ada di `CORS_ALLOWED_ORIGINS` backend (cocok persis), `NEXT_PUBLIC_TREVORA_WS_URL` sudah di-set sebelum build dan memakai `wss://` di produksi, dan ticket (berlaku 60 detik, sekali pakai) tidak habis oleh retry beruntun.
- **Foto katalog: "Alamat publik penyimpanan foto belum diatur dengan benar".** `NEXT_PUBLIC_TREVORA_STORAGE_PUBLIC_URL` hilang atau localhost pada halaman yang sudah di-deploy, atau `http:` pada halaman `https:`. Set saat build dan samakan dengan `R2_PUBLIC_BASE_URL` backend. **Unggahan gagal "mungkin diblokir CORS":** CORS bucket belum mengizinkan `PUT` dari origin dashboard.
- **Halaman login tidak merespons di Obscura saat `npm run dev`.** Gunakan build produksi (`npm run build && npx next start -p 3000`) atau `npm run preview`.
- **IP admin di audit log salah, atau pembatas per IP berlaku untuk semua admin sekaligus.** `TREVORA_BFF_SHARED_SECRET` dashboard berbeda dari `BFF_SHARED_SECRET` backend; backend mengabaikan header IP/UA tanpa memberi error.
