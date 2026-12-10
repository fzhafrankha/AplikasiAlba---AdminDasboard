# Trevora Admin Dashboard — Design

Tanggal: 2026-12-09. Status: draft, menunggu persetujuan.

Sumber kebenaran API: `/Users/isal/Documents/AplikasiAlba/AplikasiAlba-Backend/docs` (khususnya `03-api/08-admin.md`, `04-auth-security.md`, `03-api/00-index.md`) dan kode di `/Users/isal/Documents/AplikasiAlba/AplikasiAlba-Backend/internal`. Docs sendiri menyatakan kode adalah sumber kebenaran. Bila keduanya berbeda, kode menang dan perbedaannya dicatat.

## 1. Tujuan dan alasan

Membangun web admin dashboard untuk Traveller Assistant System (Trevora). Pemakainya tim admin Trevora dengan lima sub-role: `super_admin`, `finance`, `support`, `content`, `ops`. Dashboard menutup seluruh area admin di backend: verifikasi pembayaran, refund, payout, revenue, rekening platform, user, KYC tour guide, jadwal tour, booking, dokumen, support chat, broadcast, katalog (negara/destinasi/tempat/crowd), data visa, settings, dan audit log.

Alasan (asumsi saya, pemilik belum menjawab langsung): dipakai operasional harian, dengan finance sebagai pemakai paling sibuk karena setiap pembayaran traveller harus diverifikasi admin secara manual. Karena itu alur finance dibangun lebih dulu dan lebih matang.

## 2. Goals, non-goals, anti-goals

Goals:
- Admin bisa login dengan password + TOTP (termasuk setup TOTP pertama kali) dan bekerja tanpa pernah memegang token di JavaScript browser.
- Setiap area di atas punya halaman yang mencakup semua endpoint admin yang tercantum di `08-admin.md`.
- Menu dan tombol hanya muncul bila admin punya permission-nya (`permissions` dari `GET /v1/me`).
- Tiap tahap lolos uji di browser terhadap backend lokal yang sungguhan.

Non-goals:
- Bukan aplikasi mobile. `AplikasiAlbaFrontend` adalah proyek terpisah.
- Satu bahasa UI: Indonesia. Tidak ada sistem multi-bahasa.
- Tidak mengubah backend. Bila ditemukan celah di backend, dicatat dan dilaporkan, tidak ditambal dari sini.
- Tidak ada fitur di luar endpoint yang ada.

Anti-goals (gagal walau secara teknis jalan):
- Token access/refresh terbaca oleh JavaScript browser.
- BFF menjadi proxy terbuka yang meneruskan path apa pun.
- Data sensitif (KYC, dokumen, rekening refund terdekripsi, bukti transfer) diambil otomatis saat list dimuat. Backend mencatat audit setiap kali data itu dibuka, jadi pembukaan harus disengaja oleh admin.
- Nominal uang dijumlahkan lintas mata uang.
- Tombol approve pembayaran yang membuat admin menyetujui tanpa melihat nominal, nama pengirim, dan tanggal transfer.
- Angka tunable (ukuran halaman, TTL, batas, URL) tersebar sebagai literal di komponen.

## 3. Batasan

- Stack sudah ditetapkan docs: Next.js dengan BFF. Docs menyebut Vercel, tetapi **pemilik memutuskan (2026-12-09) dashboard di-deploy ke Cloudflare Workers**; backend tetap seperti di docs (Railway), kecuali pemilik menyatakan lain. BFF mengirim header `X-Trevora-BFF-Secret`, `X-Trevora-Client-IP`, `X-Trevora-Client-UA` ke backend; backend hanya mempercayai IP/UA itu bila secret cocok.
- Backend tidak punya OpenAPI. Tipe response ditulis tangan (zod) dari docs dan diverifikasi ke kode Go.
- Format response seragam: `{ success, data, meta }` atau `{ success:false, error:{code,message,details} }`. Nominal uang berupa string desimal plus `currency`.
- Admin hanya mendapat token lewat TOTP. Access token 15 menit, refresh token opaque 30 hari yang berotasi (pemakaian ulang token lama mencabut semua sesi).
- Rate limit backend: 300 request/menit per user, login 10 percobaan/15 menit, MFA 5 percobaan/5 menit. UI tidak boleh polling agresif.
- Perubahan sub-role mencabut token user itu. UI harus menangani `401 TOKEN_REVOKED` dengan kembali ke login.
- Upload file (foto katalog, bukti refund) memakai presigned PUT langsung dari browser ke R2/S3, bukan lewat API. Bucket perlu CORS yang mengizinkan origin dashboard.
- WebSocket chat support tersambung langsung dari browser memakai ticket sekali pakai, dan origin dashboard harus ada di `CORS_ALLOWED_ORIGINS`.
- Folder proyek bukan repositori git saat ini. Menjalankan `git init` dikerjakan di tahap fondasi setelah desain disetujui.

## 4. Pendekatan yang dipertimbangkan

Arsitektur:
1. Next.js App Router dengan route handler sebagai BFF. **Dipilih.** Sesuai docs, token tetap di server, IP admin asli sampai ke audit log.
2. SPA (Vite/React) yang memanggil API langsung dari browser. Ditolak: token harus ada di browser, IP admin di audit log akan salah, dan bertentangan dengan keputusan docs.
3. Kerangka admin generik (refine/react-admin). Ditolak: CRUD cepat, tetapi alur khusus (MFA, verifikasi pembayaran, data sensitif yang diaudit) tetap ditulis manual dan menyulitkan model cookie BFF.

Urutan pengerjaan (dipilih pemilik: opsi 1, bertahap per area):
- Tahap 1: fondasi (scaffold, BFF, login+TOTP, shell, RBAC, klien API, komponen dasar, harness uji) dan halaman Overview + system activity.
- Tahap 2: finance — pembayaran (antrean verifikasi, approve, reject, refund langsung), refund (daftar, complete), payout (available, buat, mark-paid, cancel), revenue, rekening platform.
- Tahap 3: ops — user (termasuk sub-role admin), KYC dan verifikasi guide + komisi, jadwal tour, booking, review dokumen.
- Tahap 4: support chat (inbox, riwayat, assign, balas), broadcast, katalog (negara, destinasi, tempat, crowd pattern), visa, settings, audit log.

## 5. Keputusan teknis (pilihan saya, bukan kesepakatan)

- Next.js versi stabil terbaru, TypeScript `strict`, Tailwind, TanStack Query untuk data, react-hook-form + zod untuk form dan validasi respons. Komponen UI: shadcn/ui bila cocok, selain itu komponen sendiri.
- Gaya kode mengikuti aturan JavaScript/TypeScript pemilik: `const` default, tipe eksplisit pada fungsi, tanpa `any`, `??` bukan `||`, listener dibersihkan.
- **BFF:** satu route handler catch-all (mis. `/api/bff/[...path]`) yang hanya meneruskan prefix yang diizinkan (daftar putih di config: `auth/*`, `me`, `admin/*`, `uploads/presign`, serta endpoint non-admin yang dipakai admin seperti `bookings/:id/cancel`, `tour-schedules/*`, `chat-rooms*`). Menyisipkan header BFF dan IP/UA klien asli. IP diambil dari `CF-Connecting-IP` (diisi Cloudflare, tidak bisa dipalsukan klien); `x-forwarded-for` tidak dipercaya di produksi dan hanya jadi cadangan saat pengembangan lokal.
- **Sesi:** access dan refresh token di cookie `httpOnly`, `Secure`, `SameSite=Strict`. `mfa_token` (5 menit) juga di cookie pendek. Refresh otomatis di server, satu permintaan refresh pada satu waktu (single-flight) karena rotasi bersifat sekali pakai. Di Cloudflare Workers (banyak isolate tanpa memori bersama), kunci di memori tidak berlaku lintas instance, dan refresh ganda dengan token lama bisa mencabut semua sesi admin. Pembangun harus memilih mekanisme yang aman lintas instance (mis. kunci terdistribusi, atau refresh hanya di satu titik sebelum token kedaluwarsa) dan mengujinya dengan request paralel. Gagal refresh atau `TOKEN_REVOKED` berarti logout. Request mutasi memeriksa `Origin`.
- **Config:** satu modul `src/config` untuk URL backend, daftar putih path, ukuran halaman, interval, dan batas. Tidak ada angka literal di komponen. Konfigurasi dipisah: bagian publik (ukuran halaman, interval, nama cookie) statis dan boleh diimpor klien; bagian server (URL backend, secret BFF, daftar putih) divalidasi malas pada request pertama, karena di Workers variabel lingkungan baru tersedia saat runtime, bukan saat build.
- **Deploy:** Cloudflare Workers memakai adapter `@opennextjs/cloudflare` (menjalankan Next.js asli) + `wrangler` (`wrangler.jsonc`, flag `nodejs_compat`). Secret (`TREVORA_BFF_SHARED_SECRET`) lewat `wrangler secret put`, variabel biasa (`TREVORA_API_BASE_URL`) lewat `wrangler.jsonc`, lokal lewat `.dev.vars`. Dashboard tidak memakai `middleware.ts`/`proxy.ts` (dukungan Node middleware di adapter masih eksperimental), semua logika sesi ada di route handler. Alternatif yang ditolak: vinext (reimplementasi API Next.js di Vite, direkomendasikan Cloudflare untuk aplikasi baru) karena bukan Next.js asli dan berisiko untuk 20 task yang bergantung pada perilaku Next.js. Origin dashboard (domain Workers atau domain kustom) wajib didaftarkan di `CORS_ALLOWED_ORIGINS` backend untuk WebSocket chat.
- **Tipe dan error:** skema zod per area di folder fitur masing-masing. Tabel pemetaan kode error backend ke pesan Indonesia ada di satu tempat bersama.
- **Data sensitif:** dibuka lewat tombol eksplisit, cache react-query `gcTime: 0`, response `Cache-Control: no-store`, tidak masuk log.
- **Uang:** komponen satu-satunya untuk menampilkan nominal, selalu dengan `currency`, tidak pernah memakai `number` untuk menjumlah (string desimal).
- **Struktur:** `src/features/<area>/` untuk tiap area (komponen, hook, skema, manifest menu+permission), `src/app/(dashboard)/<area>/` untuk rute. Fondasi membuat stub untuk semua area dan semua manifest sudah terdaftar, sehingga agen area tidak perlu menyentuh file bersama.

## 6. Eksekusi paralel dengan banyak agen

- Tahap 1 dikerjakan berurutan (satu agen), karena semua area bergantung padanya. Selesai = fondasi "dibekukan": file bersama (`src/config`, `src/lib`, `src/components/ui`, BFF, shell, registri fitur) tidak diubah agen area.
- Mulai Tahap 2, agen berjalan paralel dengan kepemilikan folder yang tidak beririsan: satu agen per kelompok area (mis. Tahap 2: pembayaran+rekening / refund+payout / revenue). Agen hanya menulis di `features/<area>/` dan `app/(dashboard)/<area>/` miliknya. Butuh perubahan di file bersama = minta lewat orkestrator, jangan edit sendiri.
- Folder ini bukan repo git, jadi isolasi worktree tidak tersedia. Pemisahan murni lewat kepemilikan folder.
- Setelah agen build selesai, review kode dan uji browser dilakukan sebelum tahap berikutnya dimulai. Orkestrator menjalankan integrasi akhir (typecheck, lint, build).

## 7. Pengujian

- Browser: **Obscura** (`/Users/isal/.local/bin/obscura`, tersedia sebagai tool MCP `mcp__obscura__*`) dipakai untuk uji alur nyata di `http://localhost:3000`: navigate, snapshot, isi form, klik, screenshot, baca console dan network.
- Backend lokal sungguhan: `docker compose up -d mysql redis s3`, `make bucket`, `make migrate`, `make run`, admin pertama via `migrate create-admin`, `CORS_ALLOWED_ORIGINS=http://localhost:3000`, `BFF_SHARED_SECRET` diisi di backend dan dashboard. Data uji (traveller, booking, bukti transfer, guide) dibuat lewat API, memakai `scripts/e2e_smoke.py` sebagai acuan. Kode TOTP admin uji dihitung dari secret yang dikembalikan `mfa/setup`.
- Satu browser Obscura dipakai bersama, jadi pengujian paralel memakai tab terpisah atau dijalankan bergantian oleh agen QA, bukan oleh tiap agen build sekaligus.
- Risiko: Obscura bukan browser penuh. Bila ia tidak bisa menjalankan fitur Next.js tertentu atau mengambil screenshot yang cukup layak, itu dilaporkan dan alternatif (mis. Playwright) hanya dipakai dengan persetujuan pemilik.
- Runtime berbeda: pengembangan harian memakai `next dev`, tetapi gerbang akhir tiap tahap dijalankan terhadap build Workers lokal (`opennextjs-cloudflare preview`, runtime workerd) karena perilaku cookie, `fetch`, dan variabel lingkungan bisa berbeda dari Node.
- Selain browser: uji unit untuk BFF (daftar putih path, penyisipan header, refresh single-flight) dan untuk komponen uang/permission.

## 8. Kriteria selesai per tahap

- Tahap 1: admin baru bisa setup TOTP, login, melihat Overview, logout; menu berubah menurut sub-role; sesi bertahan melewati kedaluwarsa access token lewat refresh; token tidak terbaca dari `document.cookie` maupun storage.
- Tahap 2: satu pembayaran dengan bukti transfer bisa di-approve dan booking menjadi `confirmed`; reject mengembalikan booking ke `pending`; refund dibuat lalu di-complete; payout dibuat lalu ditandai dibayar; revenue tampil per mata uang. Role `finance` melihat semua ini, role `content` tidak.
- Tahap 3 dan 4: setiap endpoint pada tabel `08-admin.md` punya layar yang bisa dicoba, dan tiap area lolos satu alur utama di browser.

## 9. Diserahkan ke pembangun

Versi pasti dependensi, pustaka UI, tata letak dan gaya visual, pemecahan komponen, penamaan file, cara persis menghitung kode TOTP di uji, tampilan tabel/filter per area, serta pembagian agen paralel yang rinci tiap tahap. Detail kontrak tiap endpoint dibaca dari docs dan kode saat mengerjakan area itu.
