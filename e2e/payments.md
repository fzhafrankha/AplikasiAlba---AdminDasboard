# E2E: payments (verification queue, approve, reject, refund, roles)

Target: `http://localhost:3000` (`npm run build && npx next start -p 3000`, Obscura does not hydrate `next dev`; see `e2e/auth.md`) or `http://localhost:8787` (`npm run preview`) with the local backend (`scripts/dev-backend.sh start`, `npm run seed`).
Accounts, TOTP secrets and the seeded ids (`payments.submittedId`, `payments.bookingId`, `bankAccountId`, `catalog.scheduleId`): `.seed/state.json` (never paste secrets into reports). Login, Obscura prerequisite and the MFA budget
(5 verify attempts per 5 min per admin, a TOTP code is not reusable within 90 s) are in `e2e/auth.md`. Roles used: `finance` (payments.read + payments.write), `support` (payments.read only), `content` (no payments).

Seed data: exactly 1 `submitted` payment (traveller "Siti Aminah", bank pengirim "Mandiri", Rp 1.500.000, transfer == amount, destination BCA 1234567890 a.n. PT Trevora Test) and its booking `awaiting_verification`.
Order: **Flow A** approves the seeded payment. **Flow B** needs a second `submitted` payment (created through the API, section "Create the second payment") and rejects it. Re-running Flow A needs a database reset (`npm run seed` refuses once the booking is `confirmed`).
Do the `support` check (step 28) after step 22 and before step 25, while Flow B's payment is still `submitted`, then log back in as `finance`. Tip for counting requests: wrap `window.fetch` with `browser_evaluate` (the network log is cumulative per page load).

## Flow A: queue, detail, proof, approve (as `finance`)

| # | Action | Expected |
|---|--------|----------|
| 1 | Log in as `finance`, land on `/overview`, click the card "Pembayaran menunggu verifikasi" | Count `1`; navigates to `/payments?status=submitted` |
| 2 | Read the page | Heading "Pembayaran"; select "Status" shows "Menunggu verifikasi"; text "Antrean verifikasi: diurutkan dari yang paling lama menunggu (urutan dari server)."; table caption "Daftar pembayaran" with 1 row: Siti Aminah / Mandiri, Rp 1.500.000, Rp 1.500.000, "Menunggu verifikasi", link "Lihat detail"; no badge "Berbeda dari tagihan" |
| 3 | `browser_evaluate("document.querySelectorAll('img').length")` and the network log | `0` images; exactly one `GET /api/bff/admin/payments` whose query carries `status=submitted`, `page=1`, `per_page=20`; no request to any storage/proof URL (the list rows carry presigned URLs; they must never be rendered or fetched) |
| 4 | Change "Status" to "Lunas", "Terapkan" | URL becomes `/payments?status=paid`; queue note disappears; "Tidak ada pembayaran." (nothing is paid yet); set it back to "Menunggu verifikasi" |
| 5 | Navigate `/payments?status=bogus&date_from=oops` | No error; the list shows the payment (unknown status and malformed date are dropped: the request has no `status` and no `date_from`) |
| 6 | Navigate `/payments?status=paid&date_from=2026-12-01&date_to=2026-12-31` | Both date inputs filled; the request carries `date_from` and `date_to` |
| 7 | Back to `/payments?status=submitted`, click "Lihat detail" | URL `/payments/<submittedId>`; heading "Detail pembayaran"; "Status: Menunggu verifikasi" |
| 8 | Read the regions | Region "Data transfer": Tagihan Rp 1.500.000, Nominal ditransfer Rp 1.500.000, Nama pengirim Siti Aminah, Bank pengirim Mandiri, Tanggal transfer (today, `YYYY-MM-DD`). Region "Rekening tujuan": BCA, 1234567890, PT Trevora Test, IDR. No red mismatch warning (`browser_snapshot` has no alert) |
| 9 | `document.querySelectorAll('img').length`; network log | `0`; exactly one `GET /api/bff/admin/payments/<id>`; the page HTML contains no `X-Amz-Signature` |
| 10 | Click "Tampilkan bukti transfer" | A second `GET /api/bff/admin/payments/<id>` (fresh presigned URL), then one `<img alt="Bukti transfer">` (a 1x1 PNG, tiny but present) and a "Sembunyikan" button. Click "Sembunyikan": the image is gone. The page URL never contains the proof URL |
| 11 | Look at the review section | "Setujui pembayaran" is **disabled**; checkbox "Nominal, nama pengirim, dan tanggal sudah dicocokkan dengan mutasi rekening" unchecked. Tick it: enabled; untick: disabled again. No POST so far |
| 12 | Open the same detail in a second tab (`browser_tab_new`), leave it for step 17 | Both tabs show the actions |
| 13 | Tab 1: type note `Mutasi cocok`, tick the checkbox, install a fetch counter, **double click** "Setujui pembayaran" | Exactly one `POST /api/bff/admin/payments/<id>/approve` (body `{"note":"Mutasi cocok"}`); message "Pembayaran disetujui." |
| 14 | Read the page | "Status: Lunas"; approve/reject forms gone; "Hasil peninjauan" with Komisi (rate %), Jumlah komisi + Untuk tour guide adding up to Rp 1.500.000, Dibayar timestamp; the review note "Mutasi cocok" |
| 15 | Sidebar "Ringkasan" (client-side navigation, no reload); then `/payments?status=submitted` | Overview card "Pembayaran menunggu verifikasi" shows `0` (the overview query is invalidated by the approve); the queue shows "Tidak ada pembayaran." |
| 16 | API: `GET /api/v1/admin/bookings?status=confirmed` (token from your own login, or the bookings page once built) | The seeded booking is `confirmed` |
| 17 | Tab 2 (still showing the old actions): tick the checkbox, click "Setujui pembayaran" | The backend returns 200 for an already `paid` payment: message "Pembayaran disetujui." and **no** red alert; the page then shows "Lunas" |
| 18 | On the paid payment: refund form "Refund langsung" is visible. Percent `0` then "Ajukan refund" | Alert "Persentase refund harus bilangan bulat 1-100."; no POST. Same for `101`, `12.5`, `abc` |
| 19 | Percent `10`, reason `Itikad baik`, account fields empty, "Ajukan refund" | Alert "Nama bank tujuan wajib diisi."; no POST |
| 20 | (Optional, changes refund fixtures for the refunds area; do it last) bank `BCA`, number `5551234`, holder `Siti Aminah`, "Ajukan refund", then "Ya, ajukan refund" | One `POST .../refund` body `{"percent":10,"reason":"Itikad baik","refund_account":{...}}`; message "Permintaan refund dibuat."; overview "Refund perlu ditransfer" becomes `1` |

## Create the second payment (API, needed for Flow B and the mismatch check)

The seed traveller already has an active booking on the seeded schedule (`DUPLICATE_BOOKING` if it books again), so use a second traveller on the same schedule (capacity 3). Do not edit `scripts/seed.mjs`; its calls are the template.
1. super_admin (MFA via `scripts/totp.mjs` and `.seed/state.json`) creates the traveller: `POST /api/v1/admin/users {"role":"traveller","name":"Budi Santoso","email":"traveller2@trevora.test","password":"Trevora-Traveller2-2026!"}` -> `201` (`EMAIL_ALREADY_REGISTERED` means it exists: reuse it).
2. The traveller logs in: `POST /api/v1/auth/login {"identifier":"traveller2@trevora.test","password":"..."}` -> `data.tokens.access_token`.
3. Book the seeded schedule: `POST /api/v1/bookings {"tour_schedule_id": <state.catalog.scheduleId>, "participant_count": 1}` -> `201`, `data.booking.id`.
4. `POST /api/v1/uploads/presign {"purpose":"payment_proof","content_type":"image/png","size_bytes":<n>}` -> `201` with `data.upload_url` and `data.file_key`; `PUT` the PNG bytes to `upload_url` with `Content-Type: image/png` (the 1x1 PNG base64 constant is in `scripts/seed.mjs`).
5. `POST /api/v1/bookings/<bookingId>/payment-proofs` with header `Idempotency-Key: <any unique string>` and body `{"bank_account_id": <state.bankAccountId>, "file_key": ..., "sender_name": "Budi Santoso", "sender_bank": "BNI", "transferred_amount": 1499999, "transfer_date": "<today YYYY-MM-DD>"}` -> `201`. The transfer is deliberately 1 rupiah short so this payment also exercises the mismatch warning.

## Flow B: mismatch warning and reject (as `finance`, payment from the section above)

| # | Action | Expected |
|---|--------|----------|
| 21 | `/payments?status=submitted` | One row: Budi Santoso / BNI, Rp 1.500.000, Rp 1.499.999 with badge "Berbeda dari tagihan" |
| 22 | Open its detail | Red alert "Nominal transfer tidak sama dengan tagihan. Tagihan Rp 1.500.000, ditransfer Rp 1.499.999 (selisih -Rp 1)..."; Approve still needs the checkbox (do not approve) |
| 23 | Reject reason `ab`, click "Tolak pembayaran" | Alert "Alasan penolakan minimal 3 karakter."; no confirmation box; **no** `POST` in the network log |
| 24 | Reason `Nominal kurang Rp 1, tidak cocok dengan mutasi`, "Tolak pembayaran" | Box "Konfirmasi penolakan" with "Ya, tolak pembayaran" / "Batal"; still no POST. "Batal" closes it |
| 24a | (phase 4 addition) With the confirmation open, edit the reason text | The confirmation closes (`role=alertdialog` "Konfirmasi penolakan" quotes the reason, so it must not outlive an edit); "Tolak pembayaran" again shows the new reason. Same for the refund confirmation (step 20): editing percent, reason or any account field closes it | 
| 25 | "Tolak pembayaran" then **double click** "Ya, tolak pembayaran" | Exactly one `POST /api/bff/admin/payments/<id>/reject` body `{"reason":"Nominal kurang Rp 1, tidak cocok dengan mutasi"}`; message "Pembayaran ditolak."; "Status: Ditolak"; forms gone; "Hasil peninjauan" shows the note |
| 26 | `/payments?status=submitted`; sidebar to Ringkasan | Queue empty; overview card `0` |
| 27 | API: `GET /api/v1/admin/payments/<id>` and the booking (`GET /api/v1/admin/bookings?status=pending`) | payment `rejected`; the booking is back to `pending` (hold extended) so the traveller can upload a new proof |

## Role checks

| # | Action | Expected |
|---|--------|----------|
| 28 | Clear cookies, log in as `support`, open `/payments?status=submitted` and the detail of a `submitted` payment (Flow B's, before step 25) | "Pembayaran" is in the sidebar; list and detail render; "Tampilkan bukti transfer" works; **no** "Setujui pembayaran", "Tolak pembayaran", checkbox or "Ajukan refund" anywhere |
| 29 | As `support`, open the detail of the `paid` seeded payment | Same: data visible, no refund form, no buttons. `/bank-accounts` shows "Tidak punya akses" |
| 30 | Clear cookies, log in as `content`; navigate `/payments` | "Tidak punya akses"; no `/api/bff/admin/payments` request |
| 31 | As `content`, navigate `/payments/<submittedId>` (id from `.seed/state.json`) | "Tidak punya akses"; no `/api/bff/admin/payments/<id>` request (the gate guards the whole `/payments/**` tree) |
| 32 | As `finance`, navigate `/payments/not-a-uuid` | Alert "Data tidak ditemukan." (BFF answers 404 for a malformed id), a "Coba lagi" button, and no automatic retry loop (exactly one `GET /api/bff/admin/payments/not-a-uuid`, verified over 8 s) |

## Not covered in the browser

Backend 429/503 behaviour, double click guards, validation boundaries (500-char note, 501-char reason), exact money rendering of huge amounts and per-role button visibility are covered by `payment-detail.test.tsx`, `payments-page.test.tsx`, `payments-gate.test.tsx` (the gate test runs the real dashboard layout).
