# E2E: broadcasts (`/broadcasts`)

Target, accounts, TOTP, Obscura prerequisite and the MFA budget (5 attempts per 5 minutes per admin, a code is not reusable within 90 s):
see `e2e/auth.md`. Run against a production build (`next start -p 3000`) or `npm run preview`. Browser user: `ops` (has `broadcasts.write`). Use `finance`
for the "no access" check. Never paste secrets from `.seed/state.json` into reports.

**Side effect, tell the QA lead:** step 8 sends a real broadcast to every active user with role `traveller`. The seed has ONE traveller (`.seed/state.json`
`traveller`), who gets an in-app notification (and a push if a device token exists). Nothing else is changed. The backend allows 10 broadcasts per hour per
admin (`429 TOO_MANY_BROADCASTS`); a re-run within the hour still has budget, but do not loop it.

Backend facts the UI is built around:
- `POST /admin/broadcasts/preview {audience}` -> `{recipient_count}`; `POST /admin/broadcasts {title<=100, body<=500, audience}` -> `202` with status `queued`.
  Delivery is done by the job `broadcast-dispatch`, which runs every minute: `queued -> sending -> sent` can take up to about 2 minutes. The UI polls the
  list every 30 s only while a row is `queued` or `sending`, so allow up to ~2.5 minutes in total.
- `audience` has exactly one of `roles`, `trip_country`+`country_id`, `schedule_participants`+`tour_schedule_id`, `destination_guides`+`destination_id`.
  There are no pickers for country/schedule/destination: the UI takes UUIDs as text.

## Steps (browser, `mcp__obscura__*`)

Wrap `window.fetch` with `browser_evaluate` (counter per URL and method) before the steps that count requests; the network log is cumulative per page load.

| # | Action | Expected |
|---|--------|----------|
| 1 | Log in as `ops`, menu shows "Broadcast", open `/broadcasts` | Heading "Broadcast"; form "Buat broadcast"; list "Riwayat broadcast" (empty message "Belum ada broadcast." on a fresh DB); the sidebar has NO "Log Audit" item |
| 2 | Pick "Peran pengguna" with nothing ticked, click "Hitung penerima" | Alert "Pilih minimal satu peran."; no request |
| 3 | Pick "Traveller dengan trip ke negara"; type `bukan-uuid`, click "Hitung penerima" | Alert about a valid UUID; no request. Only the field "ID negara (UUID)" is visible; the role checkboxes and the other id fields are gone. Repeat for "Peserta jadwal tur" ("ID jadwal tur (UUID)") and "Guide pada destinasi" ("ID destinasi (UUID)") |
| 4 | Back to "Peran pengguna", tick "Traveller", type title and body, but do NOT preview. Look at "Kirim" and click it | "Kirim" is disabled; no dialog; no `POST /api/bff/admin/broadcasts` |
| 5 | Click "Hitung penerima" | One `POST .../broadcasts/preview` with body `{"roles":["traveller"]}`; text "Penerima: N" (N = number of active travellers: 1 on a fresh seed, 13 after the earlier QA runs; the later steps say "N"); "Kirim" becomes enabled |
| 6 | Untick/tick "Tour guide", or type one more character in "Judul" or "Isi pesan" | "Penerima: 1" disappears and "Kirim" is disabled again; click "Hitung penerima" to get it back (invalidation on any change of audience or text) |
| 7 | Counters: paste 101 characters into "Judul", 501 into "Isi pesan" | Counters `101/100` and `501/500` in red with alerts "Judul maksimal 100 karakter." / "Isi pesan maksimal 500 karakter."; "Kirim" disabled. Restore valid text |
| 8 | With a valid preview click "Kirim" | Dialog (role alertdialog) "Kirim ke N penerima?" showing the title and the body, with "Ya, kirim" and "Batal"; focus starts on "Batal"; no POST yet. Escape closes it and focus returns to "Kirim" (Obscura: `browser_press_key` must be given `selector: "[role=alertdialog]"`, a document-level key event does not reach the dialog; a real Enter keydown on "Ya, kirim" is emulated with two synchronous `.click()` calls). Click "Batal": dialog closes, still no POST. Click "Kirim" again, then DOUBLE-click "Ya, kirim" | Exactly one `POST /api/bff/admin/broadcasts` with body `{"title":...,"body":...,"audience":{"roles":["traveller"]}}` -> 202; notice "Broadcast masuk antrean ..."; form text cleared; "Kirim" disabled (needs a new preview); the list shows the new row with status "Antre" (or "Mengirim") |
| 9 | Wait on the page (do not reload). Count `GET /api/bff/admin/broadcasts?...` | The list is requested again about every 30 s (never faster) while the row is "Antre"/"Mengirim"; the row's "Terkirim" column goes `0 / N` -> `N / N` and the status becomes "Terkirim" within ~2.5 minutes. After it shows "Terkirim", wait 70 s: NO further list requests |
| 10 | API check: log in as the seeded traveller (or query the DB) | The traveller has a notification of type `announcement` with the title/body from step 8 |
| 11 | Filter: select "Terkirim" in "Status"; also open `/broadcasts?status=sent` and `/broadcasts?status=bogus` | `?status=sent` preselects "Terkirim" and requests `...broadcasts?status=sent&page=1&per_page=20`; `bogus` falls back to "Semua" (no `status=` param) |
| 12 | (QA-C: run together with step 8; the traveller notification keeps the literal text) Plain text: send a broadcast whose body is `<b>x</b><script>1</script>` (preview first) | The list shows the literal text `<b>x</b><script>1</script>` (no bold, no script) |
| 13 | Error mapping (needs data; optional): audience `trip_country` with an unused country UUID (a random valid UUID) | Preview shows "Penerima: 0" and "Kirim" stays disabled. (Via API, create returns `422 NO_RECIPIENTS` "Tidak ada penerima untuk target ini."; 11 sends in an hour -> "Batas 10 broadcast per jam tercapai. Coba lagi nanti.") |
| 14 | Tab hidden: with a row still "Antre", switch to another tab for > 60 s (Obscura may not support this; then covered by `broadcasts.test.tsx`) | No list requests while hidden |
| 15 | Log out, log in as `finance`, open `/broadcasts` and `/broadcasts/abc` | Both show "Tidak punya akses"; no `/api/bff/admin/broadcasts` request; the sidebar has no "Broadcast" item. As `ops`, `/broadcasts/abc` is the 404 page. `/broadcasts/abc` has NO route, so a hard navigation shows the 404 page for every role (also `finance`); only a client-side `router.push` shows the gate text (QA-C) |
| 16 | Backend failure: `scripts/dev-backend.sh stop`, reload `/broadcasts` | Alert "Server tidak dapat dihubungi. Coba lagi nanti." with "Coba lagi"; at most 2 list requests; restart the backend and click "Coba lagi": exactly one new request |
