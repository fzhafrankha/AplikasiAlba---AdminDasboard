# E2E: audit log (`/audit`)

Target, accounts, TOTP, Obscura prerequisite and the MFA budget (5 attempts per 5 minutes per admin, a code is not reusable within 90 s):
see `e2e/auth.md`. Run against a production build (`next start -p 3000`) or `npm run preview`. Browser users: `super_admin` (only role with `audit.read`),
`finance` and `ops` (no access). Never paste secrets from `.seed/state.json` into reports.

Backend facts the UI is built around:
- `GET /admin/audit-logs?actor_user_id=&action=&date_from=&date_to=&page=&per_page=`; `action` is an EXACT match (not a prefix); `date_to` is inclusive (the backend
  adds one day); dates are UTC; a malformed date is silently ignored by the backend, so the UI validates it before the request.
- Rows are produced by the earlier scenarios (logins, `admin.update_setting`, `admin.create_broadcast`, ...). If the DB is fresh there are at least the login entries.

## Steps (browser, `mcp__obscura__*`)

Wrap `window.fetch` with `browser_evaluate` (counter per URL) before the steps that count requests.

| # | Action | Expected |
|---|--------|----------|
| 1 | Log in as `finance`, open `/audit` and `/audit/abc` | `/audit` shows "Tidak punya akses"; `/audit/abc` has no route, so a hard navigation shows the 404 page (a soft `router.push` shows the gate text); NO request to `/api/bff/admin/audit-logs`; the sidebar has no "Log Audit" item. Log out, repeat as `ops`: same result (ops has `/broadcasts` but not `/audit`) |
| 2 | Log in as `super_admin`, menu shows "Log Audit", open it | Heading "Log Audit"; table "Log audit" with columns Waktu, Pelaku, Aksi, Target, IP, Request ID, Metadata; newest first; exactly one `GET /api/bff/admin/audit-logs?page=1&per_page=20` |
| 3 | Read the "Waktu" cell of the first row | The UTC ISO timestamp exactly as the API gives it (e.g. `2026-12-09T03:04:05.123456Z`) and, under it, the local time followed by "(lokal)" |
| 4 | Wait 35 s | Still exactly one request (no polling) |
| 5 | Type `2026-12-10` in "Dari tanggal" and `2026-12-01` in "Sampai tanggal", click "Terapkan" | Alert "Tanggal mulai tidak boleh setelah tanggal akhir."; URL unchanged; no new request |
| 6 | Type `not-a-uuid` in "ID admin pelaku (UUID)", click "Terapkan" | Message "ID admin harus berupa UUID." under the field; no request. Also open `/audit?date_from=2026-13-01` and `/audit?date_from=2026-12-10&date_to=2026-12-01` directly: the form shows the validation message and NO `audit-logs` request is made |
| 7 | Action `admin.update_setting` (run `e2e/settings.md` first, or any PUT setting) and click "Terapkan" | URL becomes `/audit?action=admin.update_setting`; one request with `action=admin.update_setting&page=1&per_page=20`; only that action's rows; Metadata shows `{"key":"booking_hold_hours","value":12}` style text |
| 8 | Set "Dari tanggal" = "Sampai tanggal" = today (UTC date), apply | Only rows from today (UTC); a past single day with no activity shows "Tidak ada log yang cocok." (not an error) |
| 9 | Paste the UUID of the super_admin (from `.seed/state.json` admins) into "ID admin pelaku (UUID)", apply | Only that actor's rows; "Pelaku" cells show that UUID |
| 10 | Pagination: with more than 20 rows click "Berikutnya" | URL gets `page=2`, one new request, "Halaman 2 dari N"; "Sebelumnya" returns to page 1 (no `page` param) |
| 11 | Metadata expand: find a row with long metadata (e.g. an `admin.create_broadcast` row, or a setting value) | Text is cut with "…" and a "Tampilkan semua" button (`aria-expanded=false`); clicking shows everything and the button becomes "Ringkas" |
| 12 | Plain text: look at the table cells (action, target, metadata) | Everything is literal text; `document.querySelector("table b, table script, table img")` is `null`. The markup case itself needs a row containing HTML, which the seed does not have: it is covered by `audit.test.tsx` ("HTML in action, target and metadata is shown as text"). Live check (QA-C): create a platform bank account named `QA<b>Bank</b>C` (e2e/bank-accounts.md), then `/audit?action=admin.create_bank_account`: the metadata cell reads `{"bank":"QA<b>Bank</b>C","currency":"SGD"}` as text and `document.querySelectorAll("table b").length` is 0 |
| 13 | Click "Muat ulang" | Exactly one new request; rows stay visible while loading |
| 14 | Backend failure: `scripts/dev-backend.sh stop`, click "Muat ulang" | Rows stay visible and an alert "Server tidak dapat dihubungi. Coba lagi nanti." with "Coba lagi" appears above them; at most 2 requests; restart the backend, click "Coba lagi": exactly one new request, alert gone |
