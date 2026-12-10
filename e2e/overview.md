# E2E: overview and system activity

Target: `http://localhost:3000` (production build via `npx next start -p 3000`, because Obscura does not hydrate `next dev`; see `e2e/auth.md`) or `http://localhost:8787` (`npm run preview`) with the local backend (`scripts/dev-backend.sh start`, `npm run seed`).
Accounts and TOTP secrets: `.seed/state.json` (never paste them into reports). Login steps, Obscura prerequisite and the MFA budget
(5 attempts per 5 minutes per admin, a code is not reusable within 90 s) are in `e2e/auth.md`. Use `finance` and `content` once each;
wait for the next 30 s TOTP window if a fresh code is needed for the same admin.

## Steps (browser, `mcp__obscura__*`)

| # | Action | Expected |
|---|--------|----------|
| 1 | Log in as `finance` (see `e2e/auth.md`), land on `/` | Redirect to `/overview`; heading "Ringkasan" |
| 2 | Read the queue cards | "Pembayaran menunggu verifikasi" shows `1` (seed: one submitted payment); "Refund perlu ditransfer" shows `0` (the digit, not blank) |
| 3 | `browser_links` | Cards link to `/payments?status=submitted` ("Pembayaran menunggu verifikasi"), `/refunds?status=pending` ("Refund perlu ditransfer") and `/guides?verification_status=pending` ("Verifikasi pemandu tertunda": finance has `guides.read`) |
| 4 | Card for the area `finance` cannot open ("Chat dukungan belum dibalas", needs `support.chat`) | Shown with its count (`0`) but no `<a>` |
| 5 | Revenue card "Pendapatan bulan ini" | One block per currency with separate amounts, no combined total across currencies (seed data has IDR only: "Tertunda Rp 1.500.000", the rest Rp 0; after `e2e/payments.md` approved it: "Dibayar"/"Total pendapatan" Rp 1.500.000, "Komisi" Rp 150.000, "Payout pemandu" Rp 1.350.000, "Tertunda" Rp 0). Every admin role sees this card, also `content` which has no `revenue.read` (the backend `/admin/overview` allows it) |
| 6 | Activity card "Aktivitas 24 jam terakhir" | Eight rows with numbers (zeros shown as `0`) |
| 7 | Sidebar | Exactly: Ringkasan; Keuangan: Pembayaran, Rekening Bank, Pengembalian Dana, Pencairan Dana, Pendapatan; Operasional: Pengguna, Tour Guide, Jadwal Tour, Pemesanan; Sistem: Pengaturan. No Katalog, Visa, Broadcast, Dokumen, Dukungan Chat, Log Audit |
| 8 | Click "Muat ulang" | Exactly one request each to `/api/bff/admin/overview` and `/api/bff/admin/system/activity`. Obscura cannot observe the transient disabled state; the disabled state is covered by `overview.test.tsx`. Tip: wrap `window.fetch` with `browser_evaluate` to count requests (the network log is cumulative per page load) |
| 9 | `browser_reload` on `/overview` | Still logged in, same page (no redirect to `/login`) |
| 10 | Wait 35 s on the tab (use a fetch counter) | Exactly one more pair of requests (poll every `pollIntervalMs` = 30 s), not more |
| 11 | Clear cookies; log in as `content` | `/overview` shows; none of the four queue cards has a link (`browser_links` lists only the sidebar); sidebar: Ringkasan, Jadwal Tour, Katalog, Visa, Pengaturan |
| 12 | As `content`, navigate `/payments` | "Tidak punya akses" (shell gate), no `/api/bff/...payments` request |
| 13 | As `content`, navigate `/payments/abc` and `/payments/<submittedId>` | "Tidak punya akses" (the shell gate guards the whole `/payments/**` tree), no `/api/bff/admin/payments` request. Then `/paymentsx`, `/tidak-ada`, `/Payments` (case matters) | Indonesian 404 page "Halaman tidak ditemukan" with a link "Ke Ikhtisar" to `/overview` (the link text says "Ikhtisar", the sidebar says "Ringkasan"). `//payments` is redirected (308) to `/payments` -> "Tidak punya akses" (verified phase 4 QA-A) |
| 14 | As `content`, navigate `/` | Lands on `/overview` |
| 15 | As `finance`, navigate `/catalog` | "Tidak punya akses" |
| 16 | Session expiry: `browser_set_cookie` `trevora_at` = garbage (`http_only: true`, path `/`), then `browser_reload` | Network log: `GET /api/auth/session` 401, exactly one `POST /api/auth/refresh` 200, session 200, page renders |
| 17 | Same, but click "Muat ulang" without reload (two parallel BFF 401s) | Exactly one `POST /api/auth/refresh`, both requests retried with 200 |
| 18 | Set `trevora_at` garbage AND `trevora_rt` garbage (`path: /api/auth`), click "Muat ulang" | Lands on `/login`, `browser_get_cookies` empty |
