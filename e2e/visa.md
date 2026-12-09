# E2E: visa requirements (`/visa`)

Target, accounts, TOTP, Obscura prerequisite and the MFA budget (5 attempts per 5 minutes per admin, a code is not reusable within 90 s): see `e2e/auth.md`.
Run against a production build (`next start -p 3000`) or `npm run preview`. Never paste secrets from `.seed/state.json` into reports.
Browser users: `content` (`visa.read` + `visa.write`) and `finance` (no visa permission) for the gate check. No real sub-role has `visa.read` without `visa.write`; that case is covered by the unit tests.

Seed data: no visa rows are seeded. This scenario creates ONE throwaway rule for a pair that no other area uses: destination = this run's throwaway country `QA Negara <TAG>` (ISO `<QISO3>`, created in `e2e/catalog.md` step 7 with the run tag described there; every run uses its own pair, so the scenario is re-runnable) and nationality = Indonesia (`IDN`). The visa rule is deleted again in step 14; the throwaway country itself stays (countries cannot be deleted).

Backend facts the UI is built around (verified in `internal/visa/visa.go`):
- `GET /admin/visa-requirements?destination_country_id=&nationality_country_id=` is ordered OLDEST `last_verified_at` FIRST (the UI keeps that order).
- Create needs `destination_country_id`, `nationality_country_id`, `visa_required`, and `official_source_url`. `travel_purpose` defaults to `tourism`; the same (destination, nationality, purpose) answers `409 VISA_REQUIREMENT_EXISTS`.
- `official_source_url` must start with `https://` (case-sensitive). An `http://` value is rejected by the backend binding with `VALIDATION_ERROR`; `OFFICIAL_SOURCE_REQUIRED` is only for an empty value. The UI checks the prefix before any request.
- `last_verified_at` may not be after the current UTC date. Between 00:00 and 07:00 WIB the local date is already "tomorrow" in UTC, so the form uses the UTC date (hint and `max`).
- Every PATCH resets `last_verified_at` to today unless it is sent, so the edit form ALWAYS sends it (prefilled with the current value; "Verifikasi hari ini" sets today). Editing text without touching the date therefore does not re-verify the rule.
- DELETE is a HARD delete.
- Staleness: rows verified 180 days ago or more (UTC days, constant `VISA_STALE_DAYS`) are highlighted "Perlu diverifikasi ulang".

## Steps (browser, `mcp__obscura__*`)

| # | Action | Expected |
|---|--------|----------|
| 1 | Log in as `finance`, navigate `/visa` | "Tidak punya akses"; no "Visa" item in the sidebar; no request to `/api/bff/admin/visa-requirements` or `/api/bff/countries` |
| 2 | Log out, log in as `content`, navigate `/visa` | Heading "Visa"; filters "Filter negara tujuan" and "Filter kewarganegaraan"; table "Daftar aturan visa" (empty: "Belum ada aturan visa." unless other rows exist); button "Tambah aturan visa"; requests `GET /api/bff/admin/visa-requirements?page=1&per_page=20` and `GET /api/bff/countries` |
| 3 | Click "Tambah aturan visa", press "Simpan" | Alert "Pilih negara tujuan."; no request |
| 4 | Negara tujuan = "QA Negara <TAG> (<QISO3>)", Kewarganegaraan = "Indonesia (IDN)", Status visa = "Wajib visa", Sumber resmi `http://example.gov/visa`, "Simpan" | Alert "Sumber resmi wajib berupa tautan yang diawali https:// (maksimal 512 karakter)."; NO request |
| 5 | Sumber resmi `https://example.gov/visa`; field "Terakhir diverifikasi" shows today's UTC date; set it to tomorrow (UTC date + 1) | "Simpan" -> alert "Tanggal verifikasi tidak boleh di masa depan."; no request. (If the date field cannot be set by the driver, set it with `browser_evaluate` and a React-compatible input event, or skip and report it as covered by unit tests) |
| 6 | Set the date back to a date about 200 days ago (e.g. `YYYY-MM-DD` of today minus 200 days) and double-click "Simpan" | Exactly one `POST /api/bff/admin/visa-requirements` body `{"destination_country_id":"<throwaway country id>","nationality_country_id":"<IDN id>","visa_required":true,"travel_purpose":"tourism","official_source_url":"https://example.gov/visa","last_verified_at":"<that date>"}`; notice "Aturan visa ditambahkan."; the new row shows "Indonesia (IDN)", "QA Negara <TAG> (<QISO3>)", "Wisata", "Wajib visa", the old date, "200 hari lalu" and "Perlu diverifikasi ulang (180 hari atau lebih)" |
| 7 | Create the same pair again (same destination, nationality, purpose) | Alert "Data visa untuk kombinasi negara ini sudah ada. Ubah data yang ada."; the form stays open. Close it with "Tutup" |
| 8 | The new row is listed ABOVE any row verified more recently (oldest first); link "Buka sumber" has `href` `https://example.gov/visa`, `target=_blank`, `rel` containing `noopener` | OK |
| 9 | Filters: select "Filter negara tujuan" = "QA Negara <TAG> (<QISO3>)" | URL becomes `/visa?destination_country_id=<id>`; request `GET .../admin/visa-requirements?destination_country_id=<id>&page=1&per_page=20`; add "Filter kewarganegaraan" = Indonesia: both params in URL and request. Open that URL directly: both filters preselected |
| 10 | Click "Ubah visa Indonesia (IDN) ke QA Negara <TAG> (<QISO3>)" | Form "Ubah aturan visa": text line with the pair (no country pickers), "Terakhir diverifikasi" prefilled with the OLD date (not today). "Simpan" untouched -> alert "Tidak ada perubahan untuk disimpan."; no request |
| 11 | Set Biaya `USD 50`, double-click "Simpan" | Exactly one `PATCH /api/bff/admin/visa-requirements/<id>` body `{"fees":"USD 50","last_verified_at":"<the old date>"}`; notice "Aturan visa diperbarui."; the row is STILL highlighted as stale (the edit did not re-verify) |
| 12 | Edit again: click "Verifikasi hari ini", "Simpan" | One PATCH body `{"last_verified_at":"<today UTC>"}`; the row now shows "0 hari lalu" and no stale highlight |
| 13 | Edit: Sumber resmi `http://x.test`, "Simpan" | Alert about `https://`; no request |
| 14 | Click "Hapus visa Indonesia (IDN) ke QA Negara <TAG> (<QISO3>)" | Dialog 'Hapus aturan visa ... secara permanen?' stating that the deletion is permanent; no request yet; "Batal" closes it with no request. Again "Hapus", double-click "Ya, hapus permanen" -> exactly one `DELETE /api/bff/admin/visa-requirements/<id>`; notice "Aturan visa ... dihapus permanen."; the row is gone |
| 15 | Direct URL check `/visa/anything` as `finance` | There is no `/visa/[id]` route: a hard navigation shows the 404 page (a soft `router.push` shows the gate text); `/visa` itself is the gate |
| 16 | Backend failure: `scripts/dev-backend.sh stop`, reload `/visa` | Alert "Server tidak dapat dihubungi. Coba lagi nanti." with "Coba lagi"; at most 2 requests then none; restart, "Coba lagi": exactly one new request |
| 17 | Phone width (375 px) | No horizontal page scroll (the table scrolls in its own container) |

## Direct API checks (optional)

- As `finance` token: `GET /api/v1/admin/visa-requirements` -> `403` (backend remains authoritative).
- `POST /api/v1/admin/visa-requirements` with `official_source_url` `http://x.test` -> `400 VALIDATION_ERROR` (not `OFFICIAL_SOURCE_REQUIRED`); with `last_verified_at` tomorrow (UTC) -> validation error "last_verified_at tidak boleh di masa depan".
