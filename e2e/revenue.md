# E2E: revenue (`/revenue`)

Target and prerequisites: same as `e2e/overview.md` (production build via `npx next start -p 3000` or `npm run preview`, local backend, `npm run seed`, Obscura started with `--allow-private-network`). Accounts and TOTP secrets: `.seed/state.json`
(never paste them into reports). Login: `e2e/auth.md`. MFA budget: 5 attempts per 5 minutes per admin, no code reuse within 90 s.
Roles: `finance` (has `revenue.read`), `content` (does not).

Seed facts: one booking (1 participant, schedule price `SCHEDULE_PRICE = 1500000` IDR in `scripts/seed.mjs`; verify with
`state.payments.bookingId` via `GET /bookings/<id>` if in doubt) with one `submitted` payment of 1.500.000 IDR, IDR only, guide id `state.guide.profileId`,
destination id `state.catalog.destinationId`. The payment `created_at` is the day the seed ran: if that day is before the first of this month,
set "Dari tanggal" to the seed day (or earlier) in the steps below.

Step 6 depends on Task 9 (payments): finance approves the seeded payment on `/payments` first (state: `paid`). Steps 2-5 and 12 work either before or after approval.

## Steps (browser, `mcp__obscura__*`)

| # | Action | Expected |
|---|--------|----------|
| 1 | Log in as `finance`, navigate `/revenue` | Heading "Pendapatan"; fields "Dari tanggal" = first of the current month, "Sampai tanggal" = today (local date), "ID tour guide" and "ID destinasi" empty; text "Periode: 1 ... sampai ..." with those two dates; buttons "Terapkan", "Muat ulang" |
| 2 | Before any approval (seed state): wait for load | Request `GET /api/bff/admin/revenue?from=<month start>&to=<today>`. One card headed "IDR" (not a `role=region`; the heading is just the currency code): "Menunggu verifikasi" = "Rp 1.500.000", "Total pendapatan", "Dibayar", "Dikembalikan", "Komisi", "Payout pemandu" = "Rp 0". Tables "Per tour (IDR)" and "Per tour guide (IDR)" both show "Belum ada data." (pending payments are not settled). No total spanning currencies anywhere |
| 3 | Set "Dari tanggal" to a day far in the past and "Sampai tanggal" to the day before the seed day, click "Terapkan" | URL becomes `/revenue?from=...&to=...` (no `tourguide_id`); empty state "Belum ada pembayaran pada periode ini." and no currency regions |
| 4 | Set "Dari tanggal" later than "Sampai tanggal", click "Terapkan" | Inline message "Tanggal mulai tidak boleh setelah tanggal akhir." (role alert); NO request to `/api/bff/admin/revenue` (use a `window.fetch` counter via `browser_evaluate`); URL unchanged |
| 5 | Type `bukan-uuid` in "ID tour guide", click "Terapkan" | field message "ID tour guide harus berupa UUID." under the field (`aria-invalid`) plus the generic alert "Periksa kembali isian filter.", and no request. Clear it, put `state.guide.profileId` in "ID tour guide" and `state.catalog.destinationId` in "ID destinasi", click "Terapkan" | URL contains `tourguide_id=` and `destination_id=`; request carries both; IDR card as in step 2 (or step 6 after approval) |
| 6 | (after Task 9: finance approved the seeded payment) click "Muat ulang" with the full-month range | Exactly one request. IDR card: "Dibayar" = "Rp 1.500.000" (the seeded amount), "Total pendapatan" = "Rp 1.500.000", "Menunggu verifikasi" = "Rp 0", "Komisi" + "Payout pemandu" add up to Rp 1.500.000; table "Per tour (IDR)" has one row (schedule title, revenue Rp 1.500.000); table "Per tour guide (IDR)" has one row with `state.guide.profileId` |
| 7 | Copy the current URL, `browser_reload` | Same filters in the fields, same data, still logged in |
| 8 | Navigate `/revenue?from=2026-12-10&to=2026-12-01` | Inline range message, no request to `/api/bff/admin/revenue` |
| 9 | Navigate `/revenue` and wait 35 s (fetch counter) | No additional request (no polling) |
| 10 | Phone width (390 px): `/revenue` | Filters stack, tables scroll inside their own container, the page itself has no horizontal scroll |
| 11 | Log in as `content`, navigate `/revenue` | "Tidak punya akses"; no request to `/api/bff/admin/revenue`; "Pendapatan" absent from the sidebar |
| 12 | Extra data (second currency): needs a USD payment. Create a USD tour schedule + booking + payment proof via the backend API (see `scripts/seed.mjs`), or skip | Two cards headed "IDR" and "USD", each with its own tables; no combined total; USD amounts use `USD 1.234,50` formatting |
