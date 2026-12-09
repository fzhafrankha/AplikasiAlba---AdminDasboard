# E2E: payouts (`/payouts`)

Target, accounts, TOTP, Obscura prerequisite and MFA budget: see `e2e/auth.md` (production build or `npm run preview`; 5 MFA attempts per 5 minutes per admin).
Browser user: `finance` (has `payouts.write`). Do the data setup through the API with another admin (e.g. `super_admin`) so the browser login keeps its budget.

## Data setup: a payout balance does NOT exist in the seed (needs extra data and time)

A guide earning is created `pending` when a payment is approved and becomes `available` only when BOTH hold (`internal/payment/service.go EarningsAvailable`,
`internal/booking/service.go CompleteFinishedTours`, job `booking-complete-tours`, cron `*/15 * * * *`):
1. the tour schedule has ended (`tour_schedules.ends_at < now`, status `published`/`full`) so the booking becomes `completed`, and
2. there is NO `pending` refund on that booking (a pending refund blocks release; complete or avoid it).

Seed has one booking on a FUTURE schedule with a submitted payment, so:

| # | Step | Note |
|---|------|------|
| S1 | `POST /admin/payments/{payments.submittedId}/approve` (ids in `.seed/state.json`) | booking `confirmed`, earning `pending` (net = amount minus commission) |
| S2 (needs extra data, time travel) | Move the schedule into the past in MySQL: `mysql -h127.0.0.1 -ualba -palba alba -e "UPDATE tour_schedules SET starts_at = NOW() - INTERVAL 3 DAY, ends_at = NOW() - INTERVAL 2 DAY WHERE id = '<catalog.scheduleId>'"` (dev DB from `scripts/dev-backend.sh`) | Column names from `internal/tourguide/repository.go EndedSchedules` |
| S3 | Wait for the next quarter hour (job `*/15`, up to 15 min) | Schedule `completed`, booking `completed`, earning `available`, `available_at` set. Verify: `GET /admin/payouts/available` returns `[{tourguide_id, guide_name, currency:"IDR", amount, earnings_count:1}]` |
| S4 (needs extra data) | Second currency or second guide: needs another verified guide and/or a USD schedule, booking, approved payment and the same time travel. Without it the "two currencies" row check is covered by `payouts.test.tsx` only | The UI never combines currencies |
| S5 (needs extra data) | A second available balance (second booking on the same guide/currency after S2-S3) so a payout can be cancelled and another created | One balance gives one payout; after "cancel" the balance returns, which lets a single balance cover create -> cancel -> create -> mark paid |

If no balance exists, step 1 shows "Tidak ada saldo yang tersedia." and steps 3-12 cannot run: report them as BLOCKED(needs data), not failed.

## Steps (browser, `mcp__obscura__*`)

| # | Action | Expected |
|---|--------|----------|
| 1 | Log in as `finance`; sidebar "Pencairan Dana"; open `/payouts` | Heading "Pencairan Dana"; section "Saldo tersedia"; section "Daftar payout" with filters "Status" and "ID guide" |
| 2 | Read "Saldo tersedia" | One row per guide per currency: Guide (name), Mata uang, Saldo (`<Money>`, e.g. "Rp ..."), Jumlah pendapatan (`earnings_count`), button "Buat payout". No total row, no sum across currencies. With only the seed: one IDR row |
| 3 | Click "Buat payout" on the row | Confirmation text "Semua saldo tersedia Rp ... (N pendapatan) akan dibundel menjadi satu payout untuk <guide>."; field "Catatan (opsional)"; buttons "Ya, buat payout" and "Batal"; no request yet. "Batal" closes it without a request |
| 4 | Reopen, enter note `qa`, double-click "Ya, buat payout" | Exactly one `POST /api/bff/admin/payouts` with `{"tourguide_id":...,"currency":"IDR","note":"qa"}` -> 201; notice "Payout berhasil dibuat."; the balance row disappears; a new row with status "Menunggu transfer" appears in "Daftar payout" (amount = the former balance) |
| 5 | Repeat step 4 right after with the stale row (second tab, same balance) | Alert "Tidak ada saldo yang tersedia untuk dibayarkan." (`NO_AVAILABLE_EARNINGS`) |
| 6 | Pending payout row: click "Tandai dibayar", then "Simpan pembayaran" with empty / spaces-only "Nomor referensi transfer" | Alert "Nomor referensi wajib diisi."; no `mark-paid` request. 101 characters: "Nomor referensi maksimal 100 karakter." |
| 7 | Enter reference `QA-PAY-001` (note optional), double-click "Simpan pembayaran" | Exactly one `POST /api/bff/admin/payouts/<id>/mark-paid` `{"reference":"QA-PAY-001"}` -> 200; notice "Payout ditandai dibayar."; row status "Dibayar", Referensi `QA-PAY-001`, "Dibayar" date set, no action buttons on that row. Stale second submit (other tab) -> "Payout tidak dalam status pending." |
| 8 | (needs S5) Create another payout, click "Batalkan" on its row | Confirmation "Payout dibatalkan dan saldo guide kembali tersedia. Lanjutkan?" with "Ya, batalkan payout" / "Tidak"; "Tidak" sends nothing |
| 9 | Double-click "Ya, batalkan payout" | Exactly one `POST .../cancel` -> 200; notice "Payout dibatalkan. Saldo kembali tersedia."; row status "Dibatalkan"; the balance row is back in "Saldo tersedia" with the same amount and `earnings_count` |
| 10 | Filters: choose Status "Dibayar"; `/payouts?status=pending&tourguide_id=<guide uuid>` | List request carries `status=` / `tourguide_id=`; the URL values are the initial filter values; `?status=bogus&tourguide_id=abc` sends neither and shows "ID guide tidak valid (harus UUID); filter ini tidak dipakai." |
| 11 | Backend failure: `scripts/dev-backend.sh stop`, change the Status filter | Alert "Server tidak dapat dihubungi. Coba lagi nanti." with "Coba lagi"; at most 2 requests (one retry), then none; after restart "Coba lagi" sends exactly one new request |
| 12 | Log out, log in as `content` (no `payouts.write`), navigate `/payouts` and `/payouts/abc` | "Tidak punya akses" for both; no `/api/bff/admin/payouts` request. As `finance`, `/payouts/abc` is the 404 page (no nested route) |
