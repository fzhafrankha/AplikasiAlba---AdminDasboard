# E2E: refunds (`/refunds`)

Target, accounts, TOTP, Obscura prerequisite and the MFA budget (5 attempts per 5 minutes per admin, a code is not reusable within 90 s):
see `e2e/auth.md`. Run against a production build (`next start -p 3000`) or `npm run preview`; Obscura does not hydrate `next dev`.
Browser user: `finance` (has `refunds.write`). Use `super_admin` (or `finance` through the API before the browser login) for the data setup below, so the
browser login keeps its own MFA budget. Never paste secrets from `.seed/state.json` into reports.

Backend facts the UI is built around:
- `GET /admin/refunds` returns the DECRYPTED destination account of every row and the backend audits EVERY listing as `admin.view_refund_accounts`
  (no single-refund endpoint exists, so a reveal reads the row already fetched; it makes no extra request).
- Uploading a proof is `POST /uploads/presign` (`purpose=refund_proof`), then the browser `PUT`s the file directly to the returned `upload_url`.
  The local SeaweedFS S3 (`:9000`) may have NO CORS rule for the dashboard origin, in which case the direct PUT fails in the browser; the UI then shows
  "Gagal mengunggah bukti ke penyimpanan ..." and completing without proof must still work (step 15).

## Data setup (seed has only 1 SUBMITTED payment, no refund). Use the backend API, base `http://localhost:8080/api/v1`

| # | Call (admin token) | Result |
|---|--------------------|--------|
| D1 | `POST /admin/payments/{payments.submittedId}/approve` `{ "note": "qa" }` (ids in `.seed/state.json`) | Payment `paid`, booking `confirmed`, guide earning `pending` |
| D2 | `POST /admin/payments/{payments.submittedId}/refund` `{ "percent": 50, "reason": "qa partial refund", "refund_account": { "bank_name": "BCA", "account_number": "1234567890", "account_holder": "QA Traveller" } }` | Refund A `pending`, `account_provided=true`, amount = 50% (partial refund keeps the booking `confirmed`) |
| D3 (needs extra data) | A refund WITHOUT account: create a second booking + payment as the seeded traveller (same calls as `scripts/seed.mjs`: `POST /bookings`, `POST /bookings/{id}/payment-proofs`), approve it (D1), then `POST /bookings/{id}/cancel` as the traveller and do NOT call `PUT /bookings/{id}/refund-account` | Refund B `pending`, `account_provided=false` |

## Steps (browser, `mcp__obscura__*`)

Wrap `window.fetch` with `browser_evaluate` (counter of calls per URL) before the steps that count requests; the network log is cumulative per page load.

| # | Action | Expected |
|---|--------|----------|
| 1 | Log in as `finance`, `/overview`, click the card "Refund perlu ditransfer" | Count `1` (2 with D3); lands on `/refunds?status=pending`; heading "Pengembalian Dana"; filter "Status" shows "Menunggu transfer" |
| 2 | Navigate `/refunds` (no `status`) and `/refunds?status=bogus` | Filter shows "Menunggu transfer" (default and unknown values fall back to pending); `?status=completed` shows "Selesai"; `?status=` (empty) shows "Semua" |
| 3 | On `/refunds?status=pending` read the table "Daftar refund" | Row for refund A: amount "Rp ..." (50% of the payment, via `<Money>`), status "Menunggu transfer", column Rekening shows `Ada` (and `Belum diisi` for refund B). The text `1234567890`, `QA Traveller` and `BCA` appear NOWHERE on the page (`browser_evaluate("document.body.innerText.includes('1234567890')")` is `false`) |
| 4 | Count requests so far | Exactly one `GET /api/bff/admin/refunds?status=pending&page=1&per_page=20`; no polling afterwards (wait 35 s: still one) |
| 5 | Click "Detail" on refund A | Panel "Refund <id>" opens; section "Rekening tujuan" has only the button "Tampilkan rekening tujuan"; no new request; account text still absent |
| 6 | Click "Tampilkan rekening tujuan" | Bank BCA, Nomor rekening 1234567890, Atas nama QA Traveller are shown; request count unchanged (reveal reads the fetched row); button "Sembunyikan" hides it again |
| 7 | With refund B present: reveal A's account, then click "Detail" on B | A's account text disappears at once; B shows "Traveller belum mengisi rekening tujuan refund." and NO "Nomor referensi transfer" field |
| 8 | `browser_reload` | Page reloads; account hidden again (nothing persisted); one more list request |
| 9 | Audit check via API: `GET /admin/audit-logs?action=admin.view_refund_accounts` | One entry per list request made so far (steps 1-8), each with `metadata.count` = number of rows. This is expected backend behaviour (every listing is audited) |
| 10 | Panel of refund A: click "Tandai sudah ditransfer" with the field empty, then with spaces only | Alert "Nomor referensi wajib diisi."; no `POST .../complete` in the network log |
| 11 | Type 101 characters in "Nomor referensi transfer", submit | Alert "Nomor referensi maksimal 100 karakter."; no request |
| 12 | (If Obscura can set a file input) choose a `.txt` file in "Bukti transfer (opsional)"; then a file larger than 10 MB | Alerts "Tipe file tidak didukung. Gunakan JPG, PNG, WebP, atau PDF." / "Ukuran file maksimal 10 MB."; no `POST /api/bff/uploads/presign`. Otherwise covered by `refunds.test.tsx` |
| 13 | Type `QA-TRF-001` and double-click "Tandai sudah ditransfer" (no file) | Exactly one `POST /api/bff/admin/refunds/<id>/complete` with body `{"reference":"QA-TRF-001"}` -> 200; notice "Refund berhasil diselesaikan."; panel closed; list reloaded (refund A no longer in the pending list) |
| 14 | Filter "Status" = "Selesai", Detail on refund A | Status "Selesai", "Referensi transfer" `QA-TRF-001`, no form. API check: refund `completed`, payment `partially_refunded` with `refunded_amount` = 50% |
| 15 | (Needs another pending refund with account; create with D1/D2 on a fresh payment, or D2 again on a payment that is still refundable) Choose a PNG < 10 MB as proof, reference `QA-TRF-002`, submit | If S3 CORS allows the dashboard origin: presign POST (body `purpose=refund_proof`), a direct `PUT` to the `upload_url` host (`localhost:9000`, no cookies), then `complete` with `proof_file_key`; completed refund Detail shows "Tampilkan bukti transfer" -> link "Buka bukti transfer" (opens a presigned URL; `rel=noopener`). If CORS is missing (expected locally): alert "Gagal mengunggah bukti ke penyimpanan ...", NO `complete` request; click "Hapus file bukti", submit again -> completes without proof. Record which case happened |
| 16 | Stale tab: open Detail of a pending refund in the browser, complete the same refund through the API, then submit the form | Alert "Refund ini sudah diproses." (`REFUND_NOT_PENDING`); no crash |
| 17 | Backend failure: `scripts/dev-backend.sh stop`, click the "Status" filter | Alert with "Server tidak dapat dihubungi. Coba lagi nanti." and "Coba lagi"; at most 2 requests (one retry) then none; restart the backend, click "Coba lagi": exactly one new request, table back |
| 18 | Log out, log in as `content` (no `refunds.write`), navigate `/refunds`, `/refunds/abc` | Both show "Tidak punya akses"; no `/api/bff/admin/refunds` request. As `finance`, `/refunds/abc` is the 404 page (no nested route exists) |
