# E2E: overview and system activity

Target: `http://localhost:3000` (`npm run dev`) with the local backend (`scripts/dev-backend.sh start`, `npm run seed`).
Accounts and TOTP secrets: `.seed/state.json` (never paste them into reports). Login steps, Obscura prerequisite and the MFA budget
(5 attempts per 5 minutes per admin, a code is not reusable within 90 s) are in `e2e/auth.md`. Use `finance` and `content` once each;
wait for the next 30 s TOTP window if a fresh code is needed for the same admin.

## Steps (browser, `mcp__obscura__*`)

| # | Action | Expected |
|---|--------|----------|
| 1 | Log in as `finance` (see `e2e/auth.md`), land on `/` | Redirect to `/overview`; heading "Ringkasan" |
| 2 | Read the queue cards | "Pembayaran menunggu verifikasi" shows `1` (seed: one submitted payment); "Refund perlu ditransfer" shows `0` (the digit, not blank) |
| 3 | `browser_links` | Card "Pembayaran menunggu verifikasi" links to `/payments?status=submitted`; "Refund perlu ditransfer" links to `/refunds?status=pending` (finance has `payments.read` and `refunds.write`) |
| 4 | Cards for areas `finance` cannot open ("Verifikasi pemandu tertunda", "Chat dukungan belum dibalas") | Shown with a count but no `<a>` |
| 5 | Revenue card "Pendapatan bulan ini" | One block per currency (e.g. IDR and USD) with separate amounts; no combined total across currencies |
| 6 | Activity card "Aktivitas 24 jam terakhir" | Eight rows with numbers (zeros shown as `0`) |
| 7 | Sidebar | Finance groups only: Ringkasan, payments, refunds, payouts, revenue, bank accounts, settings; no catalog, visa or broadcasts |
| 8 | Click "Muat ulang" | Button disabled while loading; two requests to `/api/bff/admin/overview` and `/api/bff/admin/system/activity` (`browser_network_requests`) |
| 9 | `browser_reload` on `/overview` | Still logged in, same page (no redirect to `/login`) |
| 10 | Wait 35 s on the tab | One more pair of requests (poll every `pollIntervalMs` = 30 s), not more |
| 11 | Clear cookies; log in as `content` | `/overview` shows; queue cards have no links ("Pembayaran menunggu verifikasi" etc. plain); sidebar shows catalog, visa, schedules and not payments/refunds/payouts |
| 12 | As `content`, navigate `/payments` | "Tidak punya akses" (shell gate), no data request for payments |
