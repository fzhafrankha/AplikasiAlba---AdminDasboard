# E2E: bookings (`/bookings`, `/bookings/<id>`)

Target, accounts, TOTP, Obscura prerequisite and the MFA budget (5 attempts per 5 minutes per admin, a code is not reusable within 90 s):
see `e2e/auth.md`. Run against a production build (`next start -p 3000`) or `npm run preview`; Obscura does not hydrate `next dev`.
Browser users: `ops` (has `bookings.read` + `bookings.cancel`), `support` and `finance` (both `bookings.read` only), `content` (no bookings access).
Do the API data setup with `super_admin` so every browser login keeps its own MFA budget. Never paste secrets from `.seed/state.json` into reports.

Backend facts the UI is built around (code: `internal/booking/service.go`):
- `POST /bookings/{id}/cancel` REQUIRES `reason` (3-255 chars); the body is `{ "reason": "...", "refund_percent"?: 0-100 }`.
- Admin cancel of a PAID/CONFIRMED booking refunds 100% (`admin_cancelled:100%`) unless `refund_percent` is sent. The tiered refund policy
  (`GET /admin/settings` -> `refund_policy`) applies only to cancellations by the traveller; the panel shows it as reference.
- Cancelling a PENDING/AWAITING_VERIFICATION booking refunds nothing (and `refund_percent` is ignored: the field is hidden there).
- Only pending, awaiting_verification, paid, confirmed can be cancelled; the button is hidden for every other status.

## Data setup (API, base `http://localhost:8080/api/v1`; see `scripts/seed.mjs` for the helpers: `adminLogin`, `login`, `presignUpload`)

The seeded booking is tied to the seeded SUBMITTED payment (other areas' e2e use it): do NOT cancel it. The seeded traveller cannot book the seeded
schedule a second time (`409 DUPLICATE_BOOKING`), so create a second schedule first.

| # | Call | Result |
|---|------|--------|
| D1 | As the seeded guide: `POST /tour-schedules` (same body as seed.mjs, e.g. `date` = today + 25 days, `capacity` 3, `price` "1500000", `title` "QA cancel tour", `destination_id` = `catalog.destinationId`), then `POST /tour-schedules/{id}/publish` | Schedule S2 (published, starts well over 2 h ahead) |
| D2 | As the seeded traveller: `POST /bookings` `{ "tour_schedule_id": S2, "participant_count": 2 }` | Booking Q `pending` (unpaid). Needed for steps 10-12 |
| D3 | Repeat D1 as schedule S3 (own `date`, e.g. today + 30 days; the backend has no overlap check but keep dates distinct), then `POST /bookings` for S3 as the traveller with `participant_count: 2`; `POST /bookings/{id}/payment-proofs` (same body as seed.mjs, `Idempotency-Key` header, proof via `presignUpload(TRAV, "payment_proof")`, but `transferred_amount` = `total_price` of the booking = 2 x 1500000 = "3000000"); as `super_admin`: `POST /admin/payments/{paymentId}/approve` `{ "note": "qa" }` | Booking R `confirmed` (paid, 2 participants). Needed for steps 5-10 |
| D4 (optional) | Booking T for the "override 0" check (step 9): it needs its OWN schedule S4 (D1 with date today + 35 days), because a second booking by the same traveller on S3 returns `409 DUPLICATE_BOOKING`; then repeat the D3 booking, proof and approval on S4 | Booking T `confirmed` (paid) |

## Steps (browser, `mcp__obscura__*`)

Wrap `window.fetch` with `browser_evaluate` (counter per URL) before the steps that count requests; the network log is cumulative per page load.

| # | Action | Expected |
|---|--------|----------|
| 1 | Log in as `ops`, open `/bookings` | Heading "Pemesanan"; form "Filter pemesanan"; table "Daftar pemesanan" with the seeded booking (status "Menunggu verifikasi" or as seeded), D2/D3 bookings; Total column rendered `Rp 1.500.000`-style (never a float); traveller name shown; the page text has no passport or phone number |
| 2 | Open `/bookings?status=confirmed&date_from=2026-01-01` | Filter "Status" shows "Dikonfirmasi"; one `GET /api/bff/admin/bookings?status=confirmed&date_from=2026-01-01&page=1&per_page=20`; only confirmed rows. `?status=bogus` -> filter "Semua", no `status` in the request |
| 3 | Type `a b;c` in "ID traveller", click "Terapkan" | Alert "Isian tidak valid: ID traveller."; no new request |
| 4 | Filter by status "Dibatalkan", then Reset | Reset shows all rows again (a new request without `status`) |
| 5 | Click "Detail" on booking R | URL `/bookings/<R>`; facts: status "Dikonfirmasi", payment "Dibayar", participants 2, unit price and total via Money, traveller name, schedule title/date, guide name. No passport/phone anywhere. Button "Batalkan booking" visible |
| 6 | Click "Batalkan booking" | Panel "Batalkan booking ini?" shows "Refund default pembatalan oleh admin: 100% ..." with the booking total, the sentence about the pending refund / traveller account, and (after a moment) "Kebijakan refund untuk pembatalan oleh traveller" with the tiers from `GET /api/bff/admin/settings` (one such request). No `POST` yet |
| 7 | Click "Ya, batalkan booking" with the reason empty, then with `ab` | Alert about "Alasan pembatalan wajib diisi (3-255 karakter)."; no POST in the network log |
| 8 | Reason `QA sengketa`, "Persentase refund" = `101`, then `-1`, `1.5`, `abc` | Alert "Persentase refund harus bilangan bulat 0-100."; no POST each time |
| 9 | (On T if present) reason `QA 0 persen`, percent `0`: the panel says "Refund yang dibuat: 0% (tidak ada refund yang dicatat)"; confirm | POST body is exactly `{"reason":"QA 0 persen","refund_percent":0}`; API check: no refund row for that booking |
| 10 | On R: reason `QA batal`, percent EMPTY, double-click "Ya, batalkan booking" | Exactly ONE `POST /api/bff/bookings/<R>/cancel` with body `{"reason":"QA batal"}` (no `refund_percent` key); notice "Booking dibatalkan..."; detail refreshes: status "Dibatalkan", "Dibatalkan oleh" Admin, the reason shown; button gone. API check: a refund `pending` of 100% with `account_provided=false` (finance sees it at `/refunds`); audit `booking.cancelled` |
| 11 | Open `/bookings/<Q>` (pending, unpaid): "Batalkan booking" | Panel says the booking is unpaid, no refund, proofs are rejected; there is NO "Persentase refund" field; the cancel POST body is just `{"reason":"..."}` |
| 12 | Stale tab: open `/bookings/<Q>` and its panel, cancel Q through the API, then confirm in the browser | Alert "Status booking tidak memungkinkan aksi ini."; exactly one POST; no crash |
| 13 | Log out, log in as `support`, open `/bookings` and a detail page | Both visible; NO "Batalkan booking" button on any booking. Repeat as `finance` (also `bookings.read` only): same |
| 14 | Log in as `content`, open `/bookings` and `/bookings/abc` | Both show "Tidak punya akses"; no `/api/bff/admin/bookings` or `/api/bff/bookings/...` request. As `ops`, `/bookings/<random-uuid>` shows the alert "Booking tidak ditemukan." |
| 15 | Backend failure: `scripts/dev-backend.sh stop`, reload `/bookings` | Alert "Server tidak dapat dihubungi. Coba lagi nanti." with "Coba lagi"; at most 2 list requests (one retry) then none; restart the backend, click "Coba lagi": one new request, table back |
