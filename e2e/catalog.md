# E2E: catalog (`/catalog`): countries, destinations, tourist places, photo upload, crowd patterns

Target, accounts, TOTP, Obscura prerequisite and the MFA budget (5 attempts per 5 minutes per admin, a code is not reusable within 90 s): see `e2e/auth.md`.
Run against a production build (`next start -p 3000`) or `npm run preview`. Never paste secrets from `.seed/state.json` into reports.
Browser users: `content` (`catalog.write`, the only sub-role with the catalog besides `super_admin`), and `finance` / `ops` for the gate check.

DO NOT edit or delete SEEDED catalog rows that other areas depend on (the seeded destination and tour schedule: `.seed/state.json` `catalog.destinationId`, `catalog.scheduleId`).
Every write below targets throwaway rows with unique names ("QA Destinasi <timestamp>"). The only permanent leftover is the throwaway country (countries have NO delete endpoint).

Backend facts the UI is built around (verified in `internal/country`, `internal/upload`):
- `GET /countries` returns a plain array with NO `meta` (about 250 seeded rows); the table filters and pages it locally. Destinations and tourist places are real paginated lists.
- Country create needs `name`, `iso_code` (3 capital letters), `iso2` (2 capital letters); a used ISO code answers `409 COUNTRY_EXISTS`. PATCH is partial; the UI sends only changed fields.
- `DELETE /admin/destinations/{id}` and `/admin/tourist-places/{id}` are soft deletes. A destination used by an active tour schedule answers `422 DESTINATION_IN_USE`.
- Crowd: `PUT /admin/tourist-places/{id}/crowd-patterns {patterns:[{day_of_week 0-6 (0 = Minggu), hour 0-23, level 0-100}]}`, max 168 slots, no duplicate (day, hour), REPLACES the whole set; empty list sets the source to `unavailable`, a non-empty list to `estimated` ("Perkiraan"). No admin endpoint returns the stored weekly set (the place detail only exposes today's hours), so the editor ALWAYS starts empty and warns that saving replaces everything.
- Photos: `POST /uploads/presign {purpose:"catalog_photo"}` then a direct browser `PUT` to the storage `upload_url` with `credentials: "omit"`. The presign response has no public URL, so the page stores `NEXT_PUBLIC_ALBA_STORAGE_PUBLIC_URL` (default `http://localhost:9000/alba`, same as the backend `R2_PUBLIC_BASE_URL`) + `file_key`. The upload runs as part of Save; a failed upload stops BEFORE the destination/place request.

## Data setup

None required. For step 13 (DESTINATION_IN_USE) you need a throwaway destination with an active tour schedule: use the schedules e2e setup (`e2e/schedules.md` S1) against the throwaway destination created in step 8 (guide token: `POST /tour-schedules {destination_id: <throwaway id>, ...}`); the id is in the `GET /api/bff/destinations?...` response. Skip step 13 if no guide token is at hand and report it as SKIPPED.

## Steps (browser, `mcp__obscura__*`)

| # | Action | Expected |
|---|--------|----------|
| 1 | Log in as `finance`, navigate `/catalog` and `/catalog/countries/new` | "Tidak punya akses" on both; no "Katalog" item in the sidebar; no request to `/api/bff/countries` |
| 2 | Log out, log in as `ops`, navigate `/catalog` | Same: "Tidak punya akses" |
| 3 | Log out, log in as `content`, open the sidebar | "Katalog" and "Visa" are listed (group Konten) |
| 4 | Navigate `/catalog` | Heading "Katalog"; tabs "Negara" (selected), "Destinasi", "Tempat wisata"; table "Daftar negara" with columns Nama, Kode ISO (like `JPN / JP`), Aksi; one `GET /api/bff/countries` (no `meta`, no pagination request); text "Negara tidak bisa dihapus dari dashboard." and NO "Hapus" button anywhere on this tab |
| 5 | Type `per` in "Cari negara" | Table narrows locally (Peru...), no new request. Clear the box |
| 6 | Click "Tambah negara", click "Simpan" | Alert "Nama negara wajib diisi (maksimal 100 karakter)."; no request. Then Nama `QA Negara`, Kode ISO `ZZ`, ISO2 `ZZ`, "Simpan" -> alert "Kode ISO harus 3 huruf (contoh: JPN)."; no request |
| 7 | Kode ISO `zzz`, ISO2 `zz` (lowercase is uppercased), double-click "Simpan" | Exactly one `POST /api/bff/admin/countries` body `{"name":"QA Negara","iso_code":"ZZZ","iso2":"ZZ"}`; notice "Negara ditambahkan."; "QA Negara" in the table. Second run of the whole flow (or a second create with ISO `ZZZ`) -> alert "Kode ISO negara sudah ada." and the form stays open |
| 8 | Click "Ubah QA Negara", press "Simpan" untouched | Alert "Tidak ada perubahan untuk disimpan."; no request. Fill "Iklim" with `Tropis`, "Simpan" -> one `PATCH /api/bff/admin/countries/<id>` body exactly `{"climate_info":"Tropis"}`; notice "Negara diperbarui." |
| 9 | Tab "Destinasi" | Table "Daftar destinasi" (Nama, Negara, Popularitas, Foto, Aksi). Select "Filter negara" = QA Negara -> request `GET /api/bff/destinations?country_id=<id>&page=1&per_page=20`, empty table "Belum ada destinasi." Open `/catalog?tab=destinations&country_id=<id>`: the filter is preselected from the URL |
| 10 | "Tambah destinasi": Negara = QA Negara, Nama `QA Destinasi 1`, Latitude `91` -> "Simpan" | Alert "Latitude harus angka antara -90 dan 90."; no request. Set Latitude `-6.2`, Longitude `106.8`, Tag `Kota, Pantai`, Popularitas `5` |
| 11 | Photo field: choose a `.pdf` (or any non-image), then a PNG larger than 5 MB | Alert "Tipe file tidak didukung. Gunakan JPG, PNG, atau WebP." / "Ukuran foto maksimal 5 MB."; no presign request |
| 12 | Choose a small valid PNG/JPG, double-click "Simpan" (MAY FAIL LOCALLY, expected degrade path) | If storage allows CORS: exactly one `POST /api/bff/uploads/presign` body `{"purpose":"catalog_photo","content_type":"image/png","size_bytes":N}`, one browser `PUT` to the storage URL (no cookie/Authorization header), then ONE `POST /api/bff/admin/destinations` with body `{"country_id":...,"name":"QA Destinasi 1","latitude":-6.2,"longitude":106.8,"tags":["kota","pantai"],"popularity_score":5,"photo_url":"<public base>/public/catalog/<admin id>/<uuid>.png"}`; notice "Destinasi ditambahkan."; "Foto" column "Ada". LOCAL SeaweedFS usually has no CORS: then the browser blocks the PUT and the page shows alert "Gagal mengunggah foto ke penyimpanan (mungkin diblokir CORS atau penyimpanan bermasalah). Data tetap bisa disimpan tanpa foto." with NO `POST /admin/destinations` request (this is the expected degrade path, not a bug). Click "Batalkan foto baru" and "Simpan" again: one POST WITHOUT `photo_url`; "Foto" column "Belum ada" |
| 13 | Row "Hapus QA Destinasi 1" | Dialog "Hapus destinasi "QA Destinasi 1"?"; no request yet; "Batal" closes it. With an active schedule on this destination (data setup): "Ya, hapus destinasi" -> alert "Destinasi masih dipakai jadwal tour aktif." and the dialog stays. Without a schedule, do this at step 20 instead |
| 14 | Row "Ubah QA Destinasi 1": change Popularitas to `9` only, "Simpan" | One `PATCH /api/bff/admin/destinations/<id>` body exactly `{"popularity_score":9}`; "Destinasi diperbarui." |
| 15 | Tab "Tempat wisata": the "Tambah tempat wisata" button is disabled; choose Filter negara = QA Negara and Destinasi = QA Destinasi 1 | Request `GET /api/bff/destinations/<id>/tourist-places?page=1&per_page=20`; "Belum ada tempat wisata di destinasi ini." |
| 16 | "Tambah tempat wisata": Nama `QA Tempat 1`, Rating `5.1`, "Simpan" | Alert "Rating harus angka 0 sampai 5."; no request. Rating `4.5` -> one `POST /api/bff/admin/tourist-places` body `{"destination_id":"<id>","name":"QA Tempat 1","rating":4.5}`; "Tempat wisata ditambahkan."; row shows Keramaian "Tidak tersedia" |
| 17 | Row "Pola keramaian QA Tempat 1" | Section "Pola keramaian: QA Tempat 1" with 7 day groups (Minggu...Sabtu) of 24 empty inputs, source "Tidak tersedia", and a note: saving "mengganti seluruh pola", grid always starts empty, empty save changes the source to "Tidak tersedia", data shown as "Perkiraan" not actual |
| 18 | Type `101` in "Selasa 10:00", "Simpan pola keramaian"; then `-1`; then `1.5`; then `abc` | Each time an alert naming "Selasa" and no `PUT`; (the grid cannot hold duplicates or more than 168 cells; that is unit-tested) |
| 19 | Clear that cell; fill "Minggu 00:00" = `0`, "Senin 09:00" = `40`, "Sabtu 23:00" = `100`; double-click "Simpan pola keramaian" | Exactly one `PUT /api/bff/admin/tourist-places/<id>/crowd-patterns` body `{"patterns":[{"day_of_week":0,"hour":0,"level":0},{"day_of_week":1,"hour":9,"level":40},{"day_of_week":6,"hour":23,"level":100}]}`; notice "Pola keramaian disimpan. Sumber data: Perkiraan."; the table column Keramaian now "Perkiraan" (backend sets `estimated`) |
| 20 | Reopen "Pola keramaian QA Tempat 1" (grid empty again), fill only "Rabu 12:00" = `55`, save | Dialog "Ganti seluruh pola keramaian?" (the place already has an estimate); nothing sent until "Ya, ganti seluruh pola". Then clear the cell, save with an EMPTY grid -> dialog "Hapus semua pola keramaian?" ... "Tidak tersedia"; "Batal" sends nothing; "Ya, hapus semua pola" -> one PUT `{"patterns":[]}` and the column returns to "Tidak tersedia" |
| 21 | Row "Ubah QA Tempat 1": the form loads the place; change nothing, "Simpan"; then Kategori `Taman`, "Simpan" | "Tidak ada perubahan untuk disimpan." (no request); then one `PATCH /api/bff/admin/tourist-places/<id>` body `{"category":"Taman"}` |
| 22 | Row "Hapus QA Tempat 1": "Batal", again "Hapus", double-click "Ya, hapus tempat wisata" | One `DELETE /api/bff/admin/tourist-places/<id>`; notice 'Tempat wisata "QA Tempat 1" dihapus.'; row gone |
| 23 | Tab "Destinasi": delete "QA Destinasi 1" the same way | One `DELETE /api/bff/admin/destinations/<id>`; row gone (soft delete; with an active schedule see step 13) |
| 24 | Backend failure: `scripts/dev-backend.sh stop`, reload `/catalog` | Alert "Server tidak dapat dihubungi. Coba lagi nanti." with "Coba lagi"; at most 2 requests then none; restart, click "Coba lagi": exactly one new request, the table returns |
| 25 | Phone width (375 px) on each tab and with the crowd editor open | No horizontal page scroll (tables scroll inside their own container; the grid wraps to 4 columns) |

## Direct API checks (optional, any `content`/`super_admin` token; never `finance`)

- `GET /api/v1/tourist-places/<id>`: `crowd.source` is `estimated` after step 19 and `unavailable` after step 20; `crowd.label` starts with "Perkiraan" when today has a slot.
- As `finance`: `POST /api/v1/admin/destinations` -> `403` (backend remains authoritative).
