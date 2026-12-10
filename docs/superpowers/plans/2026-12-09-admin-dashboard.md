# Trevora Admin Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Web admin dashboard Trevora yang mencakup semua endpoint admin backend, dengan login password + TOTP, RBAC per sub-role, dan diuji di browser terhadap backend lokal.

**Architecture:** Next.js App Router. Browser hanya bicara dengan route handler Next.js (BFF), yang menyimpan token di cookie httpOnly dan meneruskan request ke backend Go dengan header `X-Trevora-BFF-Secret`, `X-Trevora-Client-IP`, `X-Trevora-Client-UA`. Tiap area adalah folder fitur sendiri (`src/features/<area>`) yang didaftarkan lewat manifest, sehingga agen paralel tidak berebut file.

**Tech Stack:** Next.js (stabil terbaru), TypeScript strict, Tailwind, shadcn/ui, TanStack Query, react-hook-form + zod, decimal.js, Vitest + Testing Library, Obscura (browser uji, tool `mcp__obscura__*`), deploy Cloudflare Workers lewat `@opennextjs/cloudflare` + `wrangler` (keputusan pemilik 2026-12-09).

**Spec:** `docs/superpowers/specs/2026-12-09-admin-dashboard-design.md`. Kontrak API: `/Users/isal/Documents/AplikasiAlba/AplikasiAlba-Backend/docs/03-api/08-admin.md` (+ `01-auth-user.md`, `05-payment.md`, `07-chat-notification.md`, `04-auth-security.md`) dan kode di `/Users/isal/Documents/AplikasiAlba/AplikasiAlba-Backend/internal`. Kode menang bila berbeda dari docs.

## Global Constraints

- Token access/refresh tidak boleh terbaca JavaScript browser. Cookie: `httpOnly`, `Secure` (kecuali `http://localhost`), `SameSite=Strict`. Satu-satunya cookie yang terbaca JS adalah `trevora_exp` (epoch detik kedaluwarsa access token, tanpa token).
- BFF hanya meneruskan path dalam daftar putih `getServerConfig().bffAllowlist`. Request non-GET wajib lolos pemeriksaan `Origin`. Semua response BFF membawa `Cache-Control: no-store`.
- Header `X-Trevora-*` dari klien dibuang; BFF yang mengisinya (IP dari `CF-Connecting-IP`; `x-forwarded-for` hanya cadangan saat pengembangan lokal, tidak dipercaya bila `CF-Connecting-IP` ada).
- Backend: access token 15 menit, refresh token 30 hari berotasi sekali pakai; pemakaian ulang mencabut semua sesi. Access token kedaluwarsa = `401 INVALID_TOKEN`; sesi dicabut = `401 TOKEN_REVOKED`.
- Rate limit backend 300 request/menit per user; login 10/15 menit; MFA 5/5 menit. Tidak ada polling lebih rapat dari `publicConfig.pollIntervalMs` (default 30000).
- Pagination: `?page=1&per_page=20`, maksimum `per_page=100`. Response `{ success, data, meta }` atau `{ success:false, error:{ code, message, details } }`.
- Nominal uang = string desimal + `currency`. Tidak pernah memakai `number` untuk menjumlah dan tidak pernah menjumlah lintas mata uang.
- Tidak ada literal tunable di komponen (ukuran halaman, interval, TTL, URL, batas): semuanya di `src/config`.
- Runtime produksi = Cloudflare Workers (workerd), bukan Node. Tidak memakai `middleware.ts`/`proxy.ts`, tidak memakai `fs` atau API Node yang tidak ada di `nodejs_compat`, dan tidak membaca `process.env` pada level modul (variabel lingkungan baru tersedia saat request). Gerbang akhir tiap tahap dijalankan terhadap `opennextjs-cloudflare preview`, bukan hanya `next dev`.
- UI berbahasa Indonesia. TypeScript tanpa `any`, `const` default, `??` bukan `||`, tipe eksplisit pada fungsi publik.
- Data sensitif (KYC guide, dokumen, rekening refund terdekripsi, bukti transfer) hanya diambil setelah klik eksplisit, `gcTime: 0`, tidak pernah di-prefetch dari list.
- Agen area hanya menulis di `src/features/<area>/` dan `src/app/(dashboard)/<area>/` miliknya. Perubahan file bersama diminta lewat orkestrator. Commit memakai `git add` pada path milik sendiri saja.
- Backend tidak diubah. Temuan celah backend dicatat di `docs/backend-findings.md`.

## Review Focus

Input atau kondisi yang tidak disebut spec tapi paling mungkin merusak. Tiap baris punya tes di task pemiliknya.

1. Banyak request paralel dengan access token kedaluwarsa: harus terjadi tepat satu pemanggilan refresh ke backend, bukan satu per request (refresh ganda mencabut semua sesi). Tes di Task 3.
2. Admin membuka URL area yang bukan haknya secara langsung: tampil halaman "Tidak punya akses", bukan layar kosong atau crash. Tes di Task 6.
3. Backend membalas `429`, `5xx`, atau tidak terjangkau: tampil state error dengan tombol coba lagi, tanpa loop retry otomatis tak terbatas. Tes di Task 5.
4. Nominal sangat besar atau berpresisi (`"1000000000000.50"`, `"0"`) dan daftar campuran mata uang: tidak ada pembulatan float, dan mata uang berbeda tidak pernah digabung. Tes di Task 5.
5. Klik ganda pada tombol mutasi (approve, reject, refund, payout, verify): tepat satu request terkirim. Tes di Task 5 (hook bersama) dan dipakai Task 9, 10.

## Struktur file

```
scripts/            dev-backend.sh, totp.mjs, seed.mjs        (Task 0)
e2e/                <area>.md = skenario browser Obscura         (tiap task area)
src/config/         public.ts, server.ts                        (Task 1)
wrangler.jsonc, open-next.config.ts, .dev.vars.example          (Task 1)
src/server/bff/     allowlist.ts, forward.ts                    (Task 2)
src/server/         session.ts                                  (Task 3)
src/app/api/bff/[...path]/route.ts                              (Task 2)
src/app/api/auth/{login,mfa/setup,mfa/verify,refresh,logout,session}/route.ts  (Task 3, 4)
src/lib/            api.ts, refresh.ts, errors.ts, money.ts, permissions.ts, use-submit-once.ts  (Task 3, 5)
src/components/     money.tsx, sensitive-reveal.tsx, data-table.tsx, ui/*   (Task 5)
src/features/registry.ts + src/features/<area>/{manifest.ts,schemas.ts,...}  (Task 6; area diisi Task 7+)
src/app/(auth)/login/page.tsx                                    (Task 4)
src/app/(dashboard)/layout.tsx + <area>/page.tsx                 (Task 6+)
```

---

## Tahap 1 — Fondasi (berurutan, satu agen)

### Task 0: Harness backend lokal dan data uji

Mesin ini tidak punya Docker (pemilik melarang memasangnya: terlalu berat), MySQL, Redis, maupun server S3 (dicek 2026-12-09); ada Homebrew, Go 1.27, dan DBngin (aplikasi terpasang, belum ada engine). Pemilik sudah mengizinkan `brew install` yang ringan. MySQL dan Redis memakai **DBngin**: pemilik membuat dan menjalankan engine MySQL 8.4 (port 3306) dan Redis (port 6379) lewat GUI DBngin; agen tidak memasang MySQL/Redis via brew dan tidak memasang Docker.

**Files:**
- Create: `scripts/dev-backend.sh`, `scripts/totp.mjs`, `scripts/totp.test.mjs`, `scripts/seed.mjs`, `.gitignore` (berisi `.seed/`, `.env*`, `node_modules`, `.next`)
- Output: `.seed/state.json`

**Interfaces:**
- Produces: `totp(secretBase32: string, nowMs?: number): string` di `scripts/totp.mjs` (RFC 6238, SHA-1, 6 digit, langkah 30 detik).
- Produces: `.seed/state.json` = `{ admins: Record<"super_admin"|"finance"|"support"|"content"|"ops", { email: string, password: string, totpSecret: string }>, traveller: { email, password, id }, guide: { email, password, id }, payments: { submittedId: string, bookingId: string }, bankAccountId: string }`.
- `scripts/dev-backend.sh start|stop|status`: backend di `http://localhost:8080`, `CORS_ALLOWED_ORIGINS=http://localhost:3000`, `BFF_SHARED_SECRET` sama dengan `TREVORA_BFF_SHARED_SECRET` dashboard.

- [ ] **Step 1: Tes TOTP.** `scripts/totp.test.mjs` (`node --test`): `totp("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 59000)` sama dengan `"287082"` (vektor RFC 6238, 8 digit `94287082`, ambil 6 digit terakhir).
- [ ] **Step 2: Jalankan, harus gagal** (`node --test scripts/`): modul belum ada.
- [ ] **Step 3: Implementasi `totp`** dengan `node:crypto` (HMAC-SHA1, dynamic truncation), tanpa dependensi.
- [ ] **Step 4: Jalankan, harus lolos.**
- [ ] **Step 5: `dev-backend.sh`.** `brew install seaweedfs mysql-client@8.4` (hanya server S3 dan klien `mysql`); skrip memeriksa MySQL (3306) dan Redis (6379) dari DBngin sudah hidup dan berhenti dengan pesan jelas bila belum; jalankan SeaweedFS S3 (9000), buat database + user `trevora`/`trevora` lewat klien `mysql`, buat bucket `trevora` (`curl -X PUT http://localhost:9000/trevora`), lalu migrate dan jalankan backend dengan variabel lingkungan yang diekspor dari skrip (jangan ubah `.env` backend). Acuan: `Makefile` dan `.env.example` backend. Verifikasi: `curl localhost:8080/readyz` → `{"status":"ok"...}`.
- [ ] **Step 6: Admin pertama.** `ADMIN_PASSWORD=... go run ./cmd/migrate create-admin` (di folder backend) membuat `super_admin`; `seed.mjs` login → `mfa/setup` → `mfa/verify` memakai `totp()`, lalu membuat empat admin lain lewat `POST /api/v1/admin/users` (`admin_roles` satu per sub-role) dan menyiapkan TOTP masing-masing.
- [ ] **Step 7: Data uji.** `seed.mjs` memakai API (acuan `04-auth-security.md`, `05-payment.md`, `04-tourguide-booking.md`, `scripts/e2e_smoke.py`): rekening platform IDR, traveller (email terverifikasi), guide terverifikasi, destinasi + schedule published, booking, bukti transfer (presign → PUT ke S3 → `POST /bookings/{id}/payment-proofs`) sehingga ada satu payment `submitted`. Tulis `.seed/state.json`. Skrip idempotent (jalan ulang tidak menggandakan).
- [ ] **Step 8: Verifikasi.** `node scripts/seed.mjs && jq '.admins.finance.email' .seed/state.json` mencetak email; `GET /api/v1/admin/payments?status=submitted` (dengan token finance) mengembalikan satu baris.
- [ ] **Step 9: Commit.** `git init` dilakukan di Task 1; commit task ini di akhir Task 1 bersama scaffold.

### Task 1: Scaffold, konfigurasi, git

**Files:**
- Create: Next.js app di root (`create-next-app`, TypeScript, Tailwind, App Router, `src/`), `src/config/public.ts`, `src/config/server.ts`, `src/config/server.test.ts`, `.dev.vars.example`, `wrangler.jsonc` (`compatibility_flags: ["nodejs_compat"]`), `open-next.config.ts`, `vitest.config.ts`
- Konfigurasi shadcn/ui, dependensi: `@tanstack/react-query zod react-hook-form @hookform/resolvers decimal.js lucide-react @opennextjs/cloudflare` dan dev `wrangler vitest @testing-library/react @testing-library/user-event jsdom`. Skrip npm: `preview` (`opennextjs-cloudflare build && opennextjs-cloudflare preview`), `deploy`, `typecheck`.

**Interfaces:**
- Produces (`src/config/public.ts`, aman diimpor klien, statis): `publicConfig: { pageSize: 20; maxPageSize: 100; pollIntervalMs: 30000; refreshLeewaySeconds: 60; cookieNames: { access: "trevora_at"; refresh: "trevora_rt"; mfa: "trevora_mfa"; exp: "trevora_exp" } }`.
- Produces (`src/config/server.ts`, hanya server): `parseServerConfig(env: Record<string, string | undefined>): ServerConfig` dan `getServerConfig(): ServerConfig` (memoized, dipanggil saat request, membaca env dari konteks Cloudflare bila ada, selain itu `process.env`). `ServerConfig` memuat `apiBaseUrl: string`, `bffSecret: string` (min 32 karakter), `bffAllowlist: readonly AllowRule[]` (`{ method: string; pattern: RegExp }`).
- `.dev.vars.example`: `TREVORA_API_BASE_URL=http://localhost:8080/api/v1`, `TREVORA_BFF_SHARED_SECRET=` (dipakai `next dev` dan `wrangler`); produksi: secret lewat `wrangler secret put TREVORA_BFF_SHARED_SECRET`.

- [ ] **Step 1: Tes.** `server.test.ts`: `parseServerConfig({})` melempar; `parseServerConfig({ TREVORA_API_BASE_URL: "http://x/api/v1", TREVORA_BFF_SHARED_SECRET: "a".repeat(31) })` melempar; dengan 32 karakter mengembalikan `apiBaseUrl === "http://x/api/v1"`; mengimpor `server.ts` tidak membaca env (tidak melempar saat dimuat tanpa env).
- [ ] **Step 2: Jalankan (`npx vitest run src/config`), harus gagal.**
- [ ] **Step 3: Scaffold + implementasi** `parseServerConfig` dengan zod (validasi malas lewat `getServerConfig`; daftar putih BFF didefinisikan di sini, diisi Task 2) dan `publicConfig`; siapkan adapter Cloudflare (`wrangler.jsonc`, `open-next.config.ts`, skrip npm).
- [ ] **Step 4: Jalankan, harus lolos; `npm run typecheck` dan `npm run build` bersih; `npm run preview` menyala dan `curl localhost:8787/` membalas 200 (halaman placeholder).**
- [ ] **Step 5: `git init`, commit pertama** (scaffold + Task 0).

### Task 2: BFF inti (daftar putih, header, Origin)

**Files:**
- Create: `src/server/bff/allowlist.ts`, `src/server/bff/forward.ts`, `src/app/api/bff/[...path]/route.ts`, tes `allowlist.test.ts`, `forward.test.ts`
- Modify: `src/config/server.ts` (isi `bffAllowlist`)

**Interfaces:**
- Consumes: `getServerConfig()` (Task 1).
- Produces: `isAllowed(method: string, path: string): boolean`; `forward(req: Request, path: string[], accessToken: string | null): Promise<Response>`; route mengekspor `GET POST PATCH PUT DELETE`.
- Daftar putih (relatif `/api/v1`): `GET|POST|PATCH|PUT|DELETE admin/**`; `GET me`; `POST uploads/presign`; `GET bookings/:id`; `POST bookings/:id/cancel`; `GET|POST|PATCH|DELETE tour-schedules/**`; `GET tour-schedules/:id/registered-travellers`; `GET trips/:id`; `GET tour-guides`; `GET visa-requirements`; `GET|POST chat-rooms**`; `POST ws/ticket`. Selain itu ditolak (`404`). Rute `auth/*` tidak lewat proxy ini (Task 3).

- [ ] **Step 1: Tes allowlist.** `isAllowed("GET","admin/payments")` true; `("POST","bookings/abc/cancel")` true; `("GET","me/export")` false; `("POST","ai/chat")` false; `("GET","admin/../me/export")`, `("GET","admin/%2e%2e/me/export")`, `("GET","//admin")` semuanya false.
- [ ] **Step 2: Tes forward.** Dengan `fetch` di-mock: request punya header `X-Trevora-Client-IP: 6.6.6.6`, `x-forwarded-for: 7.7.7.7`, `cf-connecting-ip: 1.2.3.4` dan `Cookie` → ke backend terkirim `X-Trevora-Client-IP: 1.2.3.4` (tanpa `cf-connecting-ip`, cadangan = entri pertama `x-forwarded-for`), `X-Trevora-BFF-Secret` = secret, `Authorization: Bearer <token>`, tanpa `Cookie`; `POST` dengan `Origin` berbeda dari host → `403` `{error:{code:"BAD_ORIGIN"}}` dan backend tidak dipanggil; response membawa `Cache-Control: no-store`.
- [ ] **Step 3: Jalankan, harus gagal.**
- [ ] **Step 4: Implementasi.** Normalisasi path (decode, tolak segmen `.`/`..`/kosong) sebelum mencocokkan aturan; `forward` meneruskan method, query, body, `Content-Type`, `Idempotency-Key`; `X-Trevora-Client-UA` dari `user-agent`; tidak meneruskan header hop-by-hop.
- [ ] **Step 5: Jalankan, harus lolos. Commit.**

### Task 3: Sesi, refresh aman lintas instance

Backend merotasi refresh token sekali pakai. Di Cloudflare Workers (banyak isolate tanpa memori bersama), kunci di memori tidak berlaku lintas instance, jadi refresh diorkestrasi di klien dengan satu pintu: BFF tidak pernah refresh sendiri.

**Files:**
- Create: `src/server/session.ts`, `src/app/api/auth/refresh/route.ts`, `src/app/api/auth/logout/route.ts`, `src/app/api/auth/session/route.ts`, `src/lib/refresh.ts`, `src/lib/api.ts` (bagian transport), tes `session.test.ts`, `refresh.test.ts`

**Interfaces:**
- Consumes: `publicConfig`, `getServerConfig`, `forward` (Task 2).
- Produces (`session.ts`): `type TokenPair = { access_token: string; access_token_expires_at: string; refresh_token: string; refresh_token_expires_at: string }`; `setTokens(res: Response, t: TokenPair): void`; `clearSession(res: Response): void`; `readAccessToken(req: Request): string | null`; `readRefreshToken(req: Request): string | null`.
- Produces (`refresh.ts`): `ensureFreshSession(): Promise<void>` — memakai `navigator.locks.request("trevora-refresh", ...)`; setelah mendapat kunci membaca `trevora_exp` lagi dan melewati refresh bila sudah segar (tab lain sudah memperbarui); jatuh ke promise tunggal dalam-tab bila `navigator.locks` tidak ada. Refresh juga dijadwalkan `refreshLeewaySeconds` sebelum `trevora_exp`.
- Produces (`api.ts`): `class ApiError extends Error { status: number; code: string; details: unknown }`; `request(path: string, init?: RequestInit): Promise<Response>` yang pada `401 INVALID_TOKEN` memanggil `ensureFreshSession()` sekali lalu mengulang sekali; pada `401 TOKEN_REVOKED` atau `INVALID_REFRESH_TOKEN` menghapus sesi dan mengarahkan ke `/login`.

- [ ] **Step 1: Tes refresh paralel (Review Focus 1).** `refresh.test.ts`: dengan `fetch` di-mock dan `trevora_exp` kedaluwarsa, 10 pemanggilan `request("/api/bff/admin/overview")` bersamaan menghasilkan tepat 1 panggilan ke `/api/auth/refresh` dan 10 panggilan sukses ke overview; bila refresh membalas `401 INVALID_REFRESH_TOKEN`, ke-10 pemanggilan berakhir dengan redirect `/login` dan tidak ada panggilan refresh kedua.
- [ ] **Step 2: Tes sesi.** `setTokens` menulis `trevora_at` dan `trevora_rt` dengan `HttpOnly; SameSite=Strict` dan `trevora_exp` tanpa `HttpOnly`; nilai `trevora_exp` = detik epoch dari `access_token_expires_at`; `trevora_rt` hanya `Path=/api/auth`; `clearSession` mengosongkan keempat cookie.
- [ ] **Step 3: Jalankan, harus gagal.**
- [ ] **Step 4: Implementasi.** `/api/auth/refresh` membaca `trevora_rt`, memanggil backend `POST /auth/refresh`, memanggil `setTokens`; error dikembalikan apa adanya. `/api/auth/logout` memanggil backend `POST /auth/logout` dengan refresh token lalu `clearSession`. `/api/auth/session` memanggil backend `GET /me` dan mengembalikan `user` (+ `admin_roles`, `permissions`); tanpa token → `401`.
- [ ] **Step 5: Jalankan, harus lolos. Commit.**

### Task 4: Login, setup TOTP, verifikasi TOTP

**Files:**
- Create: `src/app/api/auth/login/route.ts`, `src/app/api/auth/mfa/setup/route.ts`, `src/app/api/auth/mfa/verify/route.ts`, `src/app/(auth)/login/page.tsx`, `src/features/auth/{login-form.tsx,mfa-form.tsx,totp-setup.tsx,schemas.ts}`, tes `login-flow.test.tsx`, `e2e/auth.md`

**Interfaces:**
- Consumes: `setTokens`, `request` (Task 3). Kontrak: `POST /auth/login {identifier,password}` → `{ mfa_required, mfa_setup_required, mfa_token }`; `POST /auth/mfa/setup {mfa_token}` → `{ secret, otpauth_url }`; `POST /auth/mfa/verify {mfa_token, code}` → `{ user, tokens }`.
- Produces: `mfa_token` disimpan di cookie `trevora_mfa` (httpOnly, `Max-Age=300`); form tidak pernah memegangnya. Setup TOTP menampilkan `secret` dan QR dari `otpauth_url` (library QR kecil) dan field kode 6 digit.

- [ ] **Step 1: Tes alur.** (Testing Library, `fetch` di-mock) login `mfa_setup_required: true` → tampil layar setup dengan secret; kode 6 digit valid → redirect `/`; `401 INVALID_TOTP` → pesan "Kode salah atau sudah dipakai" dan field dikosongkan; `429 TOO_MANY_MFA_ATTEMPTS` → tombol terkunci dengan pesan yang sesuai; input kode non-digit ditolak sebelum request.
- [ ] **Step 2: Jalankan, harus gagal.**
- [ ] **Step 3: Implementasi** route handler (login menaruh `mfa_token` di cookie dan hanya mengembalikan flag `mfa_required`/`mfa_setup_required`; `verify` memanggil `setTokens`) dan form.
- [ ] **Step 4: Jalankan, harus lolos.**
- [ ] **Step 5: Skenario Obscura `e2e/auth.md`.** Dijalankan agen QA dengan `mcp__obscura__*` terhadap `http://localhost:3000` dan backend dari Task 0: login finance dengan kode dari `totp()` → masuk; `document.cookie` tidak memuat `trevora_at`/`trevora_rt` (evaluate); password salah menampilkan pesan; kode TOTP yang sama dipakai ulang ditolak.
- [ ] **Step 6: Commit.**

### Task 5: Pustaka bersama (error, uang, izin, data sensitif, kirim sekali)

**Files:**
- Create: `src/lib/errors.ts`, `src/lib/money.ts`, `src/lib/permissions.ts`, `src/lib/use-submit-once.ts`, `src/components/{money.tsx,sensitive-reveal.tsx,data-table.tsx,error-state.tsx}`, `src/lib/query.ts` (QueryClient), tes untuk tiap file.

**Interfaces:**
- Produces: `messageFor(code: string, fallback: string): string` (peta kode error backend → pesan Indonesia; default memakai `fallback`).
- Produces: `addMoney(a: string, b: string): string` (decimal.js); `groupByCurrency<T extends { currency: string }>(rows: T[]): Record<string, T[]>`; `formatMoney(amount: string, currency: string): string`. Komponen `<Money amount={string} currency={string} />`.
- Produces: `type Permission` = union dari semua nama izin di `08-admin.md` (`users.read`, `users.write`, `admins.manage`, `guides.read`, `guides.verify`, `guides.commission`, `schedules.read`, `schedules.write`, `catalog.write`, `visa.read`, `visa.write`, `bookings.read`, `bookings.cancel`, `bank_accounts.write`, `payments.read`, `payments.write`, `refunds.write`, `payouts.write`, `revenue.read`, `documents.read`, `documents.review`, `support.chat`, `broadcasts.write`, `settings.write`, `audit.read`, `trips.read`); `useCan(...perms: Permission[]): boolean` (true bila admin punya salah satu); `SessionProvider` yang mengisi `permissions` dari `/api/auth/session`.
- Produces: `useSubmitOnce<A extends unknown[], R>(fn: (...a: A) => Promise<R>): { run: (...a: A) => Promise<R | undefined>; pending: boolean }` (panggilan kedua selama `pending` diabaikan).
- Produces: `<SensitiveReveal label={string} load={() => Promise<ReactNode>} />` — tombol; data baru diambil saat diklik, tidak disimpan setelah komponen unmount.
- Produces: `<ErrorState error={ApiError} onRetry={() => void} />`; QueryClient dengan `retry: false` untuk 4xx dan `retry: 1` untuk 5xx/jaringan, tanpa retry pada `429`.
- Produces: `<DataTable columns rows meta onPage />` memakai `publicConfig.pageSize`.

- [ ] **Step 1: Tes uang (Review Focus 4).** `addMoney("1000000000000.50", "0.25")` → `"1000000000000.75"`; `addMoney("0","0")` → `"0"`; `groupByCurrency` memisahkan `IDR` dan `USD`; `<Money amount="1500000" currency="IDR" />` menampilkan `Rp` atau `IDR` dan angka berpemisah ribuan tanpa desimal; `formatMoney("12.5","USD")` dua desimal.
- [ ] **Step 2: Tes kirim sekali (Review Focus 5).** `useSubmitOnce` dengan fungsi yang tertahan: dua `run()` berturut-turut memanggil fungsi tepat sekali; `pending` true lalu false.
- [ ] **Step 3: Tes kegagalan backend (Review Focus 3).** Hook data yang menerima `429` tidak mengulang; menerima `503` mengulang tepat sekali lalu menampilkan `<ErrorState>` dengan tombol "Coba lagi" yang memicu satu request baru.
- [ ] **Step 4: Tes izin dan data sensitif.** `useCan("payments.write")` false untuk sesi `content`, true untuk `finance`; `SensitiveReveal` tidak memanggil `load` saat render, memanggil sekali saat klik, dan setelah unmount-remount tidak menampilkan data lama.
- [ ] **Step 5: Jalankan, harus gagal.**
- [ ] **Step 6: Implementasi** seluruhnya sesuai signature di atas.
- [ ] **Step 7: Jalankan, harus lolos; typecheck. Commit.**

### Task 6: Shell, registri fitur, stub semua area

**Files:**
- Create: `src/app/(dashboard)/layout.tsx`, `src/features/registry.ts`, `src/features/<area>/manifest.ts` untuk area: `overview`, `payments`, `bank-accounts`, `refunds`, `payouts`, `revenue`, `users`, `guides`, `schedules`, `bookings`, `documents`, `support`, `broadcasts`, `catalog`, `visa`, `settings`, `audit`; `src/app/(dashboard)/<area>/page.tsx` stub tiap area; `src/app/(dashboard)/forbidden.tsx`; tes `registry.test.ts`, `layout.test.tsx`

**Interfaces:**
- Produces: `interface FeatureManifest { id: string; label: string; href: string; icon: LucideIcon; group: "ringkasan"|"keuangan"|"operasional"|"dukungan"|"konten"|"sistem"; anyOf: Permission[] | "all" }`; `features: FeatureManifest[]` di `registry.ts` (mengimpor semua `manifest.ts`); `visibleFeatures(can: (p: Permission) => boolean): FeatureManifest[]`.
- Pemetaan izin → area: `overview` all; `payments` `payments.read`; `bank-accounts` `bank_accounts.write`; `refunds` `refunds.write`; `payouts` `payouts.write`; `revenue` `revenue.read`; `users` `users.read`; `guides` `guides.read`; `schedules` `schedules.read`; `bookings` `bookings.read`; `documents` `documents.read`; `support` `support.chat`; `broadcasts` `broadcasts.write`; `catalog` `catalog.write`; `visa` `visa.read`; `settings` all (tulis butuh `settings.write`); `audit` `audit.read`.
- Layout: sidebar dari `visibleFeatures`, header dengan nama admin + sub-role + tombol keluar; rute area yang izinnya tidak dimiliki merender `forbidden.tsx`.

- [ ] **Step 1: Tes.** `visibleFeatures` untuk `finance` memuat `payments`, `refunds`, `payouts`, `revenue`, `bank-accounts` dan tidak memuat `catalog`, `visa`, `broadcasts`; untuk `super_admin` memuat semua 17; sesi `content` membuka `/payments` langsung → tampil "Tidak punya akses" (Review Focus 2), bukan stub area.
- [ ] **Step 2: Jalankan, harus gagal.**
- [ ] **Step 3: Implementasi** shell, registri, dan stub (stub hanya judul + "Segera hadir" agar agen area tinggal mengisi).
- [ ] **Step 4: Jalankan, harus lolos. Commit.**

### Task 7: Overview dan aktivitas sistem

**Files:**
- Create: `src/features/overview/{schemas.ts,overview-page.tsx,activity-card.tsx}`, ganti stub `src/app/(dashboard)/overview/page.tsx` (root `/` mengarah ke sini), tes `overview.test.tsx`

**Interfaces:**
- Consumes: `request`, `<Money>`, `groupByCurrency`, `<ErrorState>`. Kontrak `GET /admin/overview`: `{ users_by_role, bookings_by_status, bookings_today, pending_guide_verifications, payments_awaiting_verification, refunds_to_transfer, open_support_chats, revenue_this_month }` dan `GET /admin/system/activity`: `{ window_hours, new_users, new_bookings, payments_submitted, payments_approved, failed_logins, refund_token_reuse, ai_messages, chat_messages }`. Verifikasi bentuk persisnya ke kode `internal/admin/admin.go`.
- Produces: `overviewSchema` dan `activitySchema` (zod). Kartu "Pembayaran menunggu verifikasi" dan "Refund perlu ditransfer" menaut ke `/payments?status=submitted` dan `/refunds?status=pending`.

- [ ] **Step 1: Tes.** Dengan data uji: `revenue_this_month` berisi dua mata uang → dua baris `<Money>` terpisah; hitungan 0 tampil `0`, bukan kosong; kartu antrean menaut ke rute yang benar.
- [ ] **Step 2: Jalankan, harus gagal. Step 3: Implementasi. Step 4: Jalankan, harus lolos.**
- [ ] **Step 5: Skenario `e2e/overview.md`:** login `finance` dan `content`; `finance` melihat kartu pembayaran menunggu = 1 (dari seed); sidebar sesuai sub-role; refresh halaman tetap login.
- [ ] **Step 6: Commit.**

### Task 8: QA Tahap 1 dan pembekuan fondasi

- [ ] **Step 1:** `npm run typecheck && npm run lint && npx vitest run && npm run build` bersih, dan `npm run preview` (workerd) naik tanpa error.
- [ ] **Step 2:** Agen QA menjalankan `e2e/auth.md` dan `e2e/overview.md` dengan Obscura terhadap `next dev` **dan** terhadap `npm run preview` (`http://localhost:8787`; tambahkan origin itu ke `CORS_ALLOWED_ORIGINS` backend lokal); hasil harus sama, selisih dicatat di `docs/workers-findings.md`; juga tes kedaluwarsa sesi: hapus cookie `trevora_at` lewat evaluate, muat ulang → halaman tetap terbuka lewat refresh; hapus `trevora_rt` → diarahkan ke `/login`. Lampirkan screenshot ke `e2e/results/phase1/`.
- [ ] **Step 3:** Bila Obscura gagal menjalankan fitur tertentu atau screenshot tidak layak, catat di `docs/obscura-findings.md` dan tanya pemilik sebelum memakai alat lain.
- [ ] **Step 4:** Tandai file bersama sebagai beku (catat di `docs/frozen.md`: `src/config`, `src/lib`, `src/components`, `src/server`, `src/features/registry.ts`, shell). Commit dan beri tag `phase-1`.

---

## Tahap 2 — Keuangan (3 agen paralel setelah Task 8)

Untuk Task 9–11 pola tiap task sama: (1) tulis tes komponen/skema dari kontrak di `08-admin.md` + `05-payment.md` dan verifikasi bentuk ke kode `internal/payment/*.go`; (2) jalankan hingga gagal; (3) implementasi halaman, skema zod, hook; (4) jalankan hingga lolos; (5) tulis `e2e/<area>.md`; (6) commit hanya path milik sendiri. Semua mutasi memakai `useSubmitOnce`, semua nominal `<Money>`, semua data sensitif `<SensitiveReveal>`.

### Task 9: Pembayaran dan rekening platform (Agen A)

**Files:** `src/features/payments/*`, `src/features/bank-accounts/*`, `src/app/(dashboard)/payments/**`, `src/app/(dashboard)/bank-accounts/**`, `e2e/payments.md`, `e2e/bank-accounts.md`

**Interfaces:**
- Consumes: Task 5 (seluruhnya), `GET/POST/PATCH/DELETE /admin/bank-accounts`, `GET /admin/payments?status=&date_from=&date_to=`, `GET /admin/payments/{id}`, `POST /admin/payments/{id}/approve {note?}`, `POST .../reject {reason}`, `POST .../refund {percent,reason,refund_account}`.
- Produces: rute `/payments`, `/payments/[id]`, `/bank-accounts`; `paymentSchema` dan `bankAccountSchema`.

Aturan yang harus tampil/tertangani (dari spec dan docs): antrean `submitted` diurutkan terlama dulu (tampilkan urutan dari server); layar detail menampilkan `amount`, `transferred_amount`, `sender_name`, `sender_bank`, `transfer_date`, rekening tujuan, dan bukti (`proof_url` presigned lewat `SensitiveReveal`) berdampingan. Tombol Approve baru aktif setelah admin mencentang "Nominal, nama pengirim, dan tanggal sudah dicocokkan dengan mutasi rekening", dan peringatan bila `transferred_amount` ≠ `amount`. Reject butuh alasan 3–500 karakter; approve `note` maksimal 500. `PAYMENT_NOT_UNDER_REVIEW` dan `PAYMENT_NOT_REFUNDABLE` dipetakan ke pesan Indonesia lewat `messageFor`. Hapus rekening yang sudah dipakai ditampilkan sebagai "dinonaktifkan".

- [ ] **Tes wajib:** klik ganda Approve → satu `POST`; Reject dengan alasan 2 karakter ditolak form; tombol Approve nonaktif sebelum centang; role `content` tidak melihat rute; approve payment yang sudah `paid` (200) tidak menampilkan error.
- [ ] **Skenario Obscura:** `finance` approve payment seed → status `paid`, antrean berkurang di Overview, booking `confirmed` terlihat di `GET /admin/bookings`; reject payment lain mengembalikan booking `pending`.

### Task 10: Refund dan payout (Agen B)

**Files:** `src/features/refunds/*`, `src/features/payouts/*`, `src/app/(dashboard)/refunds/**`, `src/app/(dashboard)/payouts/**`, `e2e/refunds.md`, `e2e/payouts.md`

**Interfaces:** `GET /admin/refunds?status=`, `POST /admin/refunds/{id}/complete {reference, proof_file_key?}`, upload bukti lewat `POST /uploads/presign` `purpose=refund_proof` lalu `PUT` langsung ke `upload_url`; `GET /admin/payouts?status=&tourguide_id=`, `GET /admin/payouts/available`, `POST /admin/payouts {tourguide_id,currency,note?}`, `POST .../mark-paid {reference,note?}`, `POST .../cancel`.
- Produces: rute `/refunds`, `/payouts`.

Aturan: list refund membuka rekening terdekripsi dan setiap listing diaudit backend, jadi rekening tujuan tampil lewat `SensitiveReveal` (list awal hanya `account_provided`); `complete` butuh `reference` (maks 100) dan ditolak bila `REFUND_ACCOUNT_MISSING`; payout dibuat per guide per mata uang dari saldo `available` (tampilkan `earnings_count`); `NO_AVAILABLE_EARNINGS`, `REFUND_NOT_PENDING`, `PAYOUT_NOT_PENDING` dipetakan ke pesan.

- [ ] **Tes wajib:** daftar refund tidak memanggil endpoint dekripsi sampai klik; klik ganda Complete → satu `POST`; `reference` kosong ditolak; payout `available` dua mata uang tampil terpisah.
- [ ] **Skenario Obscura:** refund `pending` (dibuat lewat Task 9 atau seed) di-complete dengan referensi; payout dibuat lalu ditandai dibayar; payout lain dibatalkan dan saldo kembali.

### Task 11: Revenue (Agen C)

**Files:** `src/features/revenue/*`, `src/app/(dashboard)/revenue/page.tsx`, `e2e/revenue.md`

**Interfaces:** `GET /admin/revenue?from=&to=&tourguide_id=&destination_id=` → `{ by_currency[], by_tour[], by_tour_guide[] }` (lihat contoh di `08-admin.md`). Produces `revenueSchema`.

Aturan: satu kartu per mata uang (`total_revenue`, `paid`, `pending`, `refunded`, `total_commission`, `guide_payouts`); tabel `by_tour` dan `by_tour_guide` (maks 50 baris dari server) dikelompokkan per mata uang; filter tanggal dan guide; tidak ada total gabungan lintas mata uang.

- [ ] **Tes wajib:** respons dua mata uang menghasilkan dua kartu dan tidak ada sel total gabungan; rentang `from` > `to` ditolak form; nominal presisi besar tampil utuh.
- [ ] **Skenario Obscura:** setelah Task 9 approve, kartu IDR menunjukkan `paid` sesuai nominal seed.

### Task 12: QA Tahap 2

- [ ] Agen QA menjalankan seluruh `e2e/payments.md`, `bank-accounts.md`, `refunds.md`, `payouts.md`, `revenue.md` (tab Obscura terpisah per skenario, bukan paralel pada tab yang sama), plus uji peran: `finance` penuh, `support` hanya melihat `payments` (baca), `content` tidak melihat apa pun di area ini. Typecheck, lint, vitest, build bersih; tag `phase-2`.

---

## Tahap 3 — Operasional (3 agen paralel)

Pola sama dengan Tahap 2. Acuan kontrak: `08-admin.md` bagian User Management, Tour Guide Management, Tour & Schedule, Document Review; `04-tourguide-booking.md`; `06-document-visa-passport.md`; kode `internal/user`, `internal/tourguide`, `internal/booking`, `internal/document`.

### Task 13: User dan sub-role admin (Agen D)

**Files:** `src/features/users/*`, `src/app/(dashboard)/users/**`, `e2e/users.md`

**Interfaces:** `GET /admin/users?role=&status=&search=`, `POST /admin/users`, `GET /admin/users/{id}`, `PATCH /admin/users/{id} {name,status}`, `PATCH /admin/users/{id}/role`, `PATCH /admin/users/{id}/admin-roles {admin_roles}`, `GET /admin/users/{id}/activity`.

Aturan: membuat/mengubah akun admin hanya tampil untuk `admins.manage`; password buat akun minimal 10 karakter; pesan khusus untuk `CANNOT_DISABLE_SELF`, `CANNOT_CHANGE_OWN_ROLE`, `CANNOT_REMOVE_OWN_SUPER_ADMIN`, `LAST_SUPER_ADMIN`, `NOT_AN_ADMIN`, `ADMIN_ROLES_REQUIRED`; konfirmasi eksplisit sebelum menonaktifkan; setelah mengubah sub-role/role user lain, beri tahu bahwa sesi user itu dicabut.

- [ ] **Tes wajib:** `ops` tidak melihat tombol "Tambah admin"; form admin baru tanpa `admin_roles` ditolak; klik ganda "Nonaktifkan" → satu `PATCH`; filter `search` mengirim query ter-encode.
- [ ] **Skenario Obscura:** `super_admin` membuat admin `support`, mengubah sub-role, menonaktifkan user traveller; `ops` mencoba mengubah akun admin → pesan akses ditolak.

### Task 14: Tour guide dan jadwal (Agen E)

**Files:** `src/features/guides/*`, `src/features/schedules/*`, `src/app/(dashboard)/guides/**`, `src/app/(dashboard)/schedules/**`, `e2e/guides.md`, `e2e/schedules.md`

**Interfaces:** `GET /admin/tourguides?verification_status=`, `GET /admin/tourguides/{id}`, `PATCH .../verify {verification_status,note}`, `PATCH .../commission {commission_rate|null}`, `GET /admin/tour-schedules?status=&destination_id=&tourguide_id=&date=&upcoming=`, serta endpoint non-admin `PATCH /tour-schedules/{id}`, `POST /tour-schedules/{id}/publish|cancel`, `DELETE /tour-schedules/{id}`, `GET /tour-schedules/{id}/registered-travellers`.

Aturan: antrean KYC `pending`; detail guide (dokumen KYC presigned + rekening terdekripsi) lewat `SensitiveReveal` karena tiap akses diaudit `admin.view_guide_kyc`; menolak wajib `note`; `VERIFICATION_NOT_SUBMITTED` dipetakan; komisi `null` = kembali ke default, field kosong ≠ 0; perubahan komisi diberi catatan "berlaku untuk bukti transfer yang dikirim setelahnya".

- [ ] **Tes wajib:** daftar guide tidak memanggil endpoint detail; tolak tanpa `note` ditolak form; `commission_rate` 0 terkirim `0` dan kosong terkirim `null`; klik ganda verify → satu `PATCH`.
- [ ] **Skenario Obscura:** `ops` memverifikasi guide `pending`; `finance` mengubah komisi guide; jadwal dibatalkan oleh `ops`.

### Task 15: Booking dan review dokumen (Agen F)

**Files:** `src/features/bookings/*`, `src/features/documents/*`, `src/app/(dashboard)/bookings/**`, `src/app/(dashboard)/documents/**`, `e2e/bookings.md`, `e2e/documents.md`

**Interfaces:** `GET /admin/bookings?status=&traveller_id=&tourguide_id=&tour_schedule_id=&date_from=&date_to=`, `GET /bookings/{id}`, `POST /bookings/{id}/cancel {refund_percent?}`, `GET /admin/documents?status=&traveller_id=`, `GET /admin/documents/{id}` (`file_url` presigned), `PATCH /admin/documents/{id}/review {status,reason}`.

Aturan: pembatalan booking menampilkan konsekuensi refund bertingkat sebelum konfirmasi dan `refund_percent` override opsional 0–100; dokumen dibuka lewat `SensitiveReveal` (diaudit `admin.view_document`); tolak dokumen wajib `reason`.

- [ ] **Tes wajib:** `refund_percent` 101 ditolak form; list dokumen tidak mengunduh file; klik ganda Cancel → satu `POST`; tolak tanpa alasan ditolak.
- [ ] **Skenario Obscura:** `ops` membatalkan booking; `support` meninjau dokumen (verified) dan menolak satu dengan alasan.

### Task 16: QA Tahap 3

- [ ] Jalankan semua `e2e/*.md` Tahap 3 dan uji peran (`ops` penuh pada area ini, `support` baca dokumen/booking, `finance` baca booking/guide). Quality gate bersih; tag `phase-3`.

---

## Tahap 4 — Dukungan, konten, sistem (3 agen paralel)

### Task 17: Support chat (Agen G)

**Files:** `src/features/support/*`, `src/app/(dashboard)/support/**`, `e2e/support.md`

**Interfaces:** `GET /admin/support-inbox?unanswered=true`, `GET /admin/chat-rooms/{id}/messages?before=&limit=`, `POST /admin/chat-rooms/{id}/assign`, `POST /chat-rooms` (kind `support` + `participant_id`), `POST /chat-rooms/{id}/messages`, `POST /ws/ticket`, WebSocket `GET /api/v1/ws?ticket=` langsung dari browser. Kontrak event di `06-realtime-chat.md`. Produces `useChatSocket(): { status: "connecting"|"open"|"closed"; onMessage(cb): () => void }` di folder fitur ini.

Aturan: ticket sekali pakai (60 detik) → ambil ticket baru setiap sambung ulang, dengan backoff eksponensial dan batas (konstanta bernama di `src/features/support`, bukan literal); inbox jatuh ke polling `publicConfig.pollIntervalMs` bila WebSocket gagal; lampiran lewat presign `chat_attachment`; balasan pertama otomatis meng-assign.

- [ ] **Tes wajib:** sambung ulang selalu meminta ticket baru; setelah batas gagal berhenti dan menampilkan "Koneksi terputus" dengan tombol sambung ulang; pesan duplikat (id sama) tidak tampil dua kali; unmount menutup socket dan melepas listener.
- [ ] **Skenario Obscura:** traveller seed mengirim pesan (lewat API); `support` melihatnya di inbox tanpa muat ulang bila WebSocket didukung Obscura, atau lewat polling bila tidak (catat di `docs/obscura-findings.md`); balas dan assign.

### Task 18: Broadcast, settings, audit log (Agen H)

**Files:** `src/features/broadcasts/*`, `src/features/settings/*`, `src/features/audit/*`, rute terkait, `e2e/broadcasts.md`, `e2e/settings.md`, `e2e/audit.md`

**Interfaces:** `POST /admin/broadcasts/preview {audience}`, `POST /admin/broadcasts {title,body,audience}` (`202`), `GET /admin/broadcasts?status=`, `GET /admin/broadcasts/{id}`; `GET /admin/settings`, `PUT /admin/settings/{commission-rate|refund-policy|supported-currencies|booking-hold-hours}`; `GET /admin/audit-logs?actor_user_id=&action=&date_from=&date_to=`.

Aturan: audience tepat satu dari roles / `trip_country` / `schedule_participants` / `destination_guides`; wajib preview `recipient_count` dan konfirmasi sebelum kirim; judul ≤ 100, isi ≤ 500; progres broadcast dipoll hanya selama status `queued|sending`, berhenti di `sent|failed`; `INVALID_AUDIENCE`, `NO_RECIPIENTS`, `TOO_MANY_BROADCASTS` dipetakan. Settings: komisi 0–100, kebijakan refund minimal satu tier dan wajib ada `min_hours_before: 0`, mata uang 1–30 kode ISO 4217, hold 1–72 jam; semua nilai batas dibaca dari konstanta bernama; tombol simpan hanya untuk `settings.write`. Audit log read-only dengan filter dan pagination.

- [ ] **Tes wajib:** refund policy tanpa tier 0 jam ditolak form; hold 73 jam ditolak; broadcast tidak terkirim tanpa preview dan konfirmasi; polling berhenti saat status `sent`; klik ganda Kirim → satu `POST`.
- [ ] **Skenario Obscura:** `ops` membuat broadcast ke role traveller dan melihat statusnya menjadi `sent`; `super_admin` mengubah hold ke 12 jam dan nilai tersimpan setelah muat ulang; `finance` tidak melihat menu audit.

### Task 19: Katalog dan visa (Agen I)

**Files:** `src/features/catalog/*`, `src/features/visa/*`, rute terkait, `e2e/catalog.md`, `e2e/visa.md`

**Interfaces:** `POST/PATCH /admin/countries`, `POST/PATCH/DELETE /admin/destinations`, `POST/PATCH/DELETE /admin/tourist-places`, `PUT /admin/tourist-places/{id}/crowd-patterns {patterns:[{day_of_week,hour,level}]}`, upload foto `purpose=catalog_photo` (PUT langsung ke bucket), `GET/POST/PATCH/DELETE /admin/visa-requirements?destination_country_id=&nationality_country_id=`; data baca katalog dari endpoint publik terautentikasi di `02-country-destination.md` (tambahkan ke daftar putih lewat permintaan ke orkestrator bila perlu).

Aturan: negara tidak punya DELETE; `DESTINATION_IN_USE` dan `COUNTRY_EXISTS` dipetakan; crowd pattern: grid 7×24, `level` 0–100, maks 168 slot, kosong = `unavailable`, ada pola = `estimated` ditampilkan sebagai "Perkiraan"; visa: `official_source_url` wajib `https://` (`OFFICIAL_SOURCE_REQUIRED`), `last_verified_at` tidak boleh di masa depan, daftar diurutkan terlama diverifikasi dulu, hapus = permanen dengan konfirmasi.

- [ ] **Tes wajib:** grid crowd tidak mengirim slot duplikat dan menolak level 101; URL `http://` ditolak form visa; `last_verified_at` besok ditolak; upload gagal (CORS/`502 STORAGE_UNAVAILABLE`) menampilkan error dan tidak menyimpan URL kosong.
- [ ] **Skenario Obscura:** `content` membuat destinasi dengan foto, mengisi crowd pattern, membuat aturan visa; `finance` tidak melihat menu katalog.

### Task 20: QA akhir dan integrasi

- [ ] **Step 1:** `npm run typecheck && npm run lint && npx vitest run && npm run build` bersih.
- [ ] **Step 2:** Agen QA menjalankan seluruh `e2e/*.md` berurutan dengan Obscura, dengan kelima sub-role; simpan screenshot di `e2e/results/phase4/`.
- [ ] **Step 3: Audit akhir.** `grep -rn "trevora_at\|trevora_rt" src` hanya di `src/server` dan `src/app/api`; tidak ada `localStorage`/`sessionStorage` menyimpan token; tidak ada literal ukuran halaman/interval di luar `src/config`; `docs/backend-findings.md` dan `docs/obscura-findings.md` dirangkum untuk pemilik.
- [ ] **Step 4: Gerbang Workers.** Ulangi Step 2 terhadap `npm run preview` (workerd), bukan hanya `next dev`; catat selisih di `docs/workers-findings.md`.
- [ ] **Step 5: Panduan deploy.** `README.md` memuat cara menjalankan lokal (`scripts/dev-backend.sh start`, `node scripts/seed.mjs`, `npm run dev`) dan cara deploy: `wrangler login`, `wrangler secret put TREVORA_BFF_SHARED_SECRET` (nilai sama dengan `BFF_SHARED_SECRET` backend), `TREVORA_API_BASE_URL` di `wrangler.jsonc` ke URL backend produksi, `npm run deploy`, lalu daftarkan origin dashboard di `CORS_ALLOWED_ORIGINS` backend. Deploy ke akun Cloudflare milik pemilik dilakukan oleh pemilik, bukan agen.
- [ ] **Step 6:** Commit dan tag `phase-4`.
