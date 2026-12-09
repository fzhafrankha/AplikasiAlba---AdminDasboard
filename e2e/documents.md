# E2E: documents (`/documents`)

Target, accounts, TOTP, Obscura prerequisite and the MFA budget (5 attempts per 5 minutes per admin, a code is not reusable within 90 s):
see `e2e/auth.md`. Run against a production build (`next start -p 3000`) or `npm run preview`; Obscura does not hydrate `next dev`.
Browser users: `support` (has `documents.read` + `documents.review`), `finance` (no `documents.read`). `ops` also has both. Do the data setup and the
audit checks through the API (as the seeded traveller / `super_admin`) so each browser login keeps its own MFA budget.
Never paste secrets from `.seed/state.json` or presigned urls into reports.

Backend facts the UI is built around (code: `internal/document/document.go`):
- `GET /admin/documents` returns metadata only. Its rows contain NO traveller id or name (the list cannot show who owns a document; the filter
  "ID traveller" works), and the upstream rows include `ocr_extracted_data` (passport numbers): the BFF now STRIPS it on the list endpoint (the list response keeps `ocr_confidence` only), and the dashboard never stores or renders it. The detail response (`GET admin/documents/{id}`) still carries the key (null when no OCR ran) next to `file_url`; the page does not render it.
- `GET /admin/documents/{id}` returns the presigned `file_url` and is audited as `admin.view_document` on EVERY call. The dashboard calls it only
  when "Tampilkan dokumen" is clicked.
- `PATCH /admin/documents/{id}/review` `{status:"verified"|"rejected", reason}` (reason required, max 255, only when rejecting). Its response is the
  full view WITH a fresh `file_url` and it writes one more `admin.view_document` audit entry: expected, not a UI bug. A rejection sends a
  notification to the traveller. Statuses: `uploaded`, `verified`, `rejected`.

## Data setup (NEEDS EXTRA DATA: the seed has no documents). API base `http://localhost:8080/api/v1`, helpers in `scripts/seed.mjs`

As the seeded traveller (`login(TRAVELLER)` gives the token), create two documents:

| # | Call | Result |
|---|------|--------|
| D1 | `POST /uploads/presign` `{ "purpose": "document", "content_type": "image/png", "size_bytes": <n> }` (purpose `document` is traveller-only) -> `{ file_key, upload_url, headers }` | Presigned upload |
| D2 | `PUT <upload_url>` with the returned `headers` and the PNG bytes (seed.mjs `PNG`) | 200 from storage (SeaweedFS `:9000`) |
| D3 | `POST /documents` `{ "type": "passport", "file_key": "<file_key>" }` | Document A `uploaded` (image) |
| D4 | Repeat D1-D3 with `content_type: "application/pdf"` (a real minimal PDF starting `%PDF-`; the backend only checks the stored content type and size, but keep the file valid) and `type: "visa"` | Document B `uploaded` (PDF) |
| D5 | Repeat once more with `type: "identity_card"` | Document C `uploaded`, consumed only by step 16 (stale tab) |

## Steps (browser, `mcp__obscura__*`)

Wrap `window.fetch` with `browser_evaluate` (counter per URL) before the steps that count requests.

| # | Action | Expected |
|---|--------|----------|
| 1 | Log in as `support`, open `/documents` | Heading "Dokumen"; filter "Status" = "Diunggah" (the review queue is the default); table "Daftar dokumen" with A, B and C: Jenis "Paspor"/"Visa", Status "Diunggah", Tipe file `image/png` / `application/pdf`. NO file, thumbnail, passport number or presigned url anywhere in the page (`document.body.innerHTML` has no `X-Amz-Signature`) |
| 2 | Network log | One `GET /api/bff/admin/documents?status=uploaded&page=1&per_page=20`; NO request to `/api/bff/admin/documents/<id>` |
| 3 | Open `/documents?status=` and `/documents?status=bogus&traveller_id=<traveller id>` | "Semua" shows every status; the bogus status falls back to "Diunggah"; `traveller_id` is sent in the request |
| 4 | Click "Detail" on A | Panel "Dokumen <id>" with Jenis, Status, Diunggah, Tipe file, a "Tampilkan dokumen" button and the form "Tinjau dokumen". Still NO `GET /api/bff/admin/documents/<id>` |
| 5 | Click "Tampilkan dokumen" | Exactly one `GET /api/bff/admin/documents/<A>`; an image "Pratinjau dokumen" (`referrerpolicy="no-referrer"`) and a link "Buka dokumen (tautan sementara)" (`target=_blank`, `rel="noopener noreferrer"`). The page URL contains no part of the file url. (If the browser cannot load the image from `localhost:9000` the broken image is fine; record it) |
| 6 | Click "Sembunyikan", then "Tampilkan dokumen" again | A second `GET .../<A>` (no caching) |
| 7 | With A revealed click "Detail" on B | A's image/link disappear at once; B shows only "Tampilkan dokumen"; request count unchanged until you click; revealing B shows a link only (PDF: no `<img>`, no iframe) |
| 8 | API check as `super_admin`: `GET /admin/audit-logs?action=admin.view_document` | One entry per reveal click (steps 5, 6, 7 = 3) for the matching document ids, and nothing for list loads or panel opens |
| 9 | Panel A: leave "Keputusan" unselected, click "Simpan keputusan" | Alert "Pilih keputusan: terverifikasi atau tolak."; no PATCH |
| 10 | Choose "Tolak", leave "Alasan penolakan" empty (then only spaces), click "Simpan keputusan" | Alert "Alasan penolakan wajib diisi."; no PATCH. The helper text says the traveller will receive a notification |
| 11 | Paste 256 characters | Alert "Alasan penolakan maksimal 255 karakter."; no PATCH |
| 12 | Reason `Foto buram, unggah ulang`, "Simpan keputusan" | Confirmation "Konfirmasi keputusan": "Dokumen akan ditandai ditolak". Still no PATCH. Editing the reason or decision withdraws the confirmation |
| 13 | Confirm with a double click on "Ya, simpan keputusan" | Exactly ONE `PATCH /api/bff/admin/documents/<A>/review` with body `{"status":"rejected","reason":"Foto buram, unggah ulang"}`; notice "Keputusan tersimpan."; panel closes; list reloaded (A no longer in the "Diunggah" queue). No presigned url is rendered. API check: audit `admin.review_document` plus one extra `admin.view_document`; traveller `GET /notifications` has "Dokumen perlu diunggah ulang" |
| 14 | Filter "Ditolak" (choose it, click "Terapkan"), "Detail" on A | Status "Ditolak", "Alasan penolakan" shown, "Ditinjau oleh" Admin |
| 15 | Status "Diunggah" (select + "Terapkan"), "Detail" on B (not C), choose "Terverifikasi", "Simpan keputusan", confirm | PATCH body exactly `{"status":"verified"}` (no `reason`); notice; B now under "Terverifikasi" |
| 16 | Stale tab on C (untouched by steps 1-15 except listing): open the panel of C, review C through the API (`PATCH /admin/documents/<C>/review` as `super_admin`), then submit the form in the browser | The backend still accepts a re-review (it does not check the old status): the notice appears; no crash. If a 404 `DOCUMENT_NOT_FOUND` is returned (document deleted by the traveller) the alert "Dokumen tidak ditemukan." appears |
| 17 | Log out, log in as `finance`, open `/documents` | "Tidak punya akses"; no `/api/bff/admin/documents` request at all |
| 18 | (Not run by the wave QA agents: stopping the backend is forbidden for them; run by hand.) Backend failure: `scripts/dev-backend.sh stop`, reload `/documents` | Alert "Server tidak dapat dihubungi. Coba lagi nanti." with "Coba lagi"; at most 2 requests then none |
| 19 | As `support` open `/documents/abc`; as `finance` open `/documents/abc` | Both: the 404 page (no nested route exists, so the permission gate on `/documents` is not involved; verified for both roles) |
| 20 (added) | As `support`, from the page, `fetch('/api/bff/admin/documents?status=&page=1&per_page=20')` and `fetch('/api/bff/admin/documents/<A>')` | List body has NO `ocr_extracted_data` key and no `file_url`; detail body has `file_url` (presigned) and the `ocr_extracted_data` key (null). Each detail fetch writes one `admin.view_document` audit row |
