# E2E: tour guides (`/guides`)

Target, accounts, TOTP, Obscura prerequisite and the MFA budget (5 attempts per 5 minutes per admin, a code is not reusable within 90 s): see `e2e/auth.md`.
Run against a production build (`next start -p 3000`) or `npm run preview`; Obscura does not hydrate `next dev`. Never paste secrets from `.seed/state.json` into reports.
Browser users: `ops` (`guides.read` + `guides.verify`), `finance` (`guides.read` + `guides.commission`), `support` (`guides.read` only), `content` (no guides access).

Backend facts the UI is built around:
- `GET /admin/tourguides` (list) has NO email, KYC documents, decrypted bank account, `verified_at` or `verified_by`. It has name, rating, `verification_status`, `verification_note`, `bank_account_masked`, `commission_rate` (null = platform default).
- `GET /admin/tourguides/{id}` returns email + presigned KYC URLs (10 min) + the DECRYPTED bank account + `verified_at`/`verified_by`, and the backend audits EVERY call as `admin.view_guide_kyc`. The UI calls it only when "Tampilkan dokumen KYC dan rekening" is clicked.
- `PATCH .../verify` and `PATCH .../commission` answer with that same full view, so the backend also writes an `admin.view_guide_kyc` audit entry for each of them (side effect, not avoidable from the UI). The UI discards everything but the status.

## Data setup. Backend API base `http://localhost:8080/api/v1`

The seed has ONE guide (Alex Tanaka, `verified`, BCA 1234567890) and no pending one. Steps G1-G5 need extra data: create a pending guide with the API (use a `super_admin` token via the API before the browser login, so the browser login keeps its MFA budget).

| # | Call | Result |
|---|------|--------|
| G1 | `POST /admin/users` (super_admin token) `{ "role": "tour_guide", "name": "QA Guide", "email": "qa-guide@alba.test", "password": "Alba-QaGuide-2026!!" }` | Guide account, email already verified, profile `unsubmitted` (this is also the "unsubmitted" case) |
| G2 | `POST /auth/login` `{ "identifier": "qa-guide@alba.test", "password": "Alba-QaGuide-2026!!" }` | `tokens.access_token` of the guide |
| G3 | `POST /uploads/presign` (guide token) `{ "purpose": "guide_kyc", "content_type": "image/png", "size_bytes": <png size> }`, then `PUT` the PNG to `upload_url` | `file_key` (same helper as `presignUpload` in `scripts/seed.mjs`) |
| G4 | `POST /me/tourguide-profile/verification` (guide token) `{ "documents": [{ "type": "id_card", "file_key": "<G3>" }], "bank_account": { "bank_name": "Mandiri", "account_number": "5550001112", "account_holder": "QA Guide" } }` | Profile `pending` |
| G5 | Repeat G1-G4 with another email (`qa-guide2@alba.test`) to have a second pending guide (reject case) | Second `pending` guide |

## Steps (browser, `mcp__obscura__*`)

Wrap `window.fetch` with `browser_evaluate` (counter of calls per URL) before the steps that count requests.

| # | Action | Expected |
|---|--------|----------|
| 1 | Log in as `ops`, `/overview`, click the guides queue card (needs G4) | Lands on `/guides?verification_status=pending`; heading "Tour Guide"; filter "Status verifikasi" = "Menunggu review"; table "Daftar tour guide" lists QA Guide |
| 2 | Navigate `/guides` (no param), `/guides?verification_status=bogus`, `/guides?verification_status=` | First two: "Menunggu review"; the empty value: "Semua" (all guides incl. Alex Tanaka `Terverifikasi`) |
| 3 | On the list read page text and network log | Exactly one `GET /api/bff/admin/tourguides?verification_status=pending&page=1&per_page=20`; NO request to `/api/bff/admin/tourguides/<id>`; text `5550001112`, `qa-guide@alba.test` appear nowhere (`document.body.innerText.includes(...)` false); column Rekening shows only the masked `Mandiri ******1112 a.n. QA Guide` |
| 4 | Click "Detail" on QA Guide | Panel "Detail tour guide QA Guide" with status "Menunggu review", rating, "Komisi" = "Default platform", masked account, button "Tampilkan dokumen KYC dan rekening", helper "Buka dokumen KYC di atas dan periksa sebelum memutuskan."; still no request to `/admin/tourguides/<id>` |
| 5 | Click "Tampilkan dokumen KYC dan rekening" | One `GET /api/bff/admin/tourguides/<id>`; shows email, a link "Buka dokumen Kartu identitas (tautan sementara)" (`target=_blank`, `rel` has `noopener`), Bank Mandiri / 5550001112 / QA Guide; "Sembunyikan" hides it again. API check: `GET /admin/audit-logs?action=admin.view_guide_kyc` has one new entry |
| 6 | With a second guide in the list (Alex Tanaka via filter "Semua"): reveal QA Guide, then click "Detail" on Alex Tanaka | QA Guide's email/bank text disappears at once; Alex's panel shows only the reveal button |
| 7 | `browser_reload` | Page reloads; nothing revealed; no cached KYC |
| 8 | QA Guide panel (as `ops`): click "Tolak" with the note empty, then with spaces only | Alert "Catatan wajib diisi saat menolak verifikasi."; no dialog; no `PATCH` in the network log |
| 9 | Type `KTP buram` in "Catatan", click "Tolak" | Dialog "Tolak verifikasi tour guide ini?"; "Batal" closes it with no request |
| 10 | Click "Tolak" again, double-click "Ya, tolak" | Exactly one `PATCH /api/bff/admin/tourguides/<id>/verify` body `{"verification_status":"rejected","note":"KTP buram"}`; notice "Verifikasi QA Guide ditolak."; row gone from the pending list. API check: guide `rejected`, `verification_note` "KTP buram" |
| 11 | The second pending guide (G5): click "Verifikasi", double-click "Ya, verifikasi" | Exactly one `PATCH .../verify` body `{"verification_status":"verified","note":""}`; notice "... berhasil diverifikasi (<date>)."; in "Semua" the guide is "Terverifikasi"; its revealed KYC shows "Diverifikasi" date and "Diverifikasi oleh (ID)" (the ops admin id). No bank/KYC text left on the page after the notice |
| 12 | Filter "Belum mengajukan" (needs G1 only, without G4) and open that guide | Buttons "Verifikasi" and "Tolak" are disabled; text "Tour guide belum mengajukan dokumen verifikasi ..." |
| 13 | Stale case: open a `pending` guide in the browser, reject it through the API, then click "Verifikasi" in the browser (rejected guides can be re-verified, so this only succeeds). To see `VERIFICATION_NOT_SUBMITTED` instead, call the PATCH directly on an `unsubmitted` guide: `422` with that code (the UI maps it to "Tour guide belum mengajukan dokumen verifikasi.") | Documented behaviour; the UI disables the button for `unsubmitted` rows |
| 14 | Log out; log in as `finance`, `/guides?verification_status=` , Detail on Alex Tanaka | No "Verifikasi"/"Tolak" buttons and no "Catatan" field; section "Komisi tour guide" shows "Komisi saat ini: default platform", field "Komisi (%)" empty, helper "Berlaku untuk bukti transfer yang dikirim setelahnya." |
| 15 | Enter `101`, then `-1`, `abc`, `1,234`, save each | Alert each time (range / 2 decimals); no `PATCH .../commission` in the network log |
| 16 | Enter `0`, double-click "Simpan komisi" | Exactly one `PATCH .../commission` body `{"commission_rate":0}`; notice "Komisi Alex Tanaka menjadi 0%."; list column Komisi shows `0%` (NOT "Default"); "Komisi saat ini: 0%" |
| 17 | Enter `12,5`, save | Body `{"commission_rate":12.5}`; shows `12,5%` |
| 18 | Clear the field (empty), save | Body `{"commission_rate":null}`; notice "... dikembalikan ke default platform."; "Komisi saat ini: default platform". Restore this state after the run (throwaway guide advised: use QA Guide instead of Alex if other scenarios need the default) |
| 19 | Log out; log in as `support`, Detail on any guide | Summary and the KYC reveal button only; no verify and no commission controls |
| 20 | Log out; log in as `content`; navigate `/guides` and `/guides/abc` | Both "Tidak punya akses"; no `/api/bff/admin/tourguides` request. There is no nested guide route, so as `ops`, `/guides/abc` is the 404 page |
| 21 | Backend failure: `scripts/dev-backend.sh stop`, change the filter | Alert "Server tidak dapat dihubungi. Coba lagi nanti." with "Coba lagi"; at most 2 requests (one retry) then none; restart, click "Coba lagi": exactly one new request, table back |
