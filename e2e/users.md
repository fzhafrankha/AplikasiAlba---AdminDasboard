# E2E: users and admin sub-roles (`/users`, `/users/<id>`)

Target, accounts, TOTP, Obscura prerequisite and the hydration note: see `e2e/auth.md` (production build on `:3000` or `npm run preview`
on `:8787`; secrets in `.seed/state.json`, never paste them into reports). MFA budget: 5 verify attempts per 5 minutes per admin, a code is
not reusable within 90 s, so log in as `super_admin` once and as `ops` once (wait for a fresh 30 s window if needed).

## DESTRUCTIVE-ACTION RULES FOR QA (read first)

- Do NOT disable, suspend, change the role of, or edit the name of any SEEDED account: `super_admin`, `finance`, `support`, `content`, `ops`
  (admins), `traveller@trevora.test`, `guide@trevora.test`. Other phases of QA log in with them. A suspended `ops` or a `super_admin` that lost its
  role cannot log in and blocks the remaining phases; the session of the target is also revoked immediately.
- Only touch accounts created for this test (steps 3, 9 and 13). Never change the sub-roles of a seeded admin; only of the throwaway admin from step 3.
- Use unique emails per run (e.g. `qa-admin-<unix-time>@trevora.test`, `qa-traveller-<unix-time>@trevora.test`). Passwords: at least 10 characters.
  Never copy a password into the report.

## Steps as `super_admin` (permissions `users.read`, `users.write`, `admins.manage`)

| # | Action | Expected |
|---|--------|----------|
| 1 | Log in as `super_admin`, open `/users` | Heading "Pengguna"; table caption "Daftar pengguna" lists the seeded accounts; own row shows "(Anda)"; buttons "Muat ulang", "Tambah pengguna", "Tambah admin" are visible |
| 2 | Choose Role = Admin, then Status = Aktif; reload the page | URL has `?role=admin&status=active` and the selects/table keep the filters after reload; changing a filter drops `page` from the URL |
| 3 | Click "Tambah admin". Fill name, a unique email and password `short`, tick "Support", submit | Red message "Password minimal 10 karakter.", NO request to `POST /api/bff/admin/users` in the network log |
| 3a | Reload the form with name + unique email + a valid password, tick nothing, submit | "Pilih minimal satu sub-role admin.", no POST |
| 3b | Tick "Support", click "Tampilkan password" (field becomes text), click "Sembunyikan password", submit | One `POST /api/bff/admin/users` with 201; "Akun dibuat: <name> (<email>)." and "Admin baru wajib mendaftarkan TOTP saat login pertama."; the password is not shown anywhere on the page; the field is emptied; the new admin appears in the list (filter Role = Admin) |
| 3c | Submit the same email again | "Email sudah terdaftar." |
| 4 | Type `qa admin` in "Cari nama atau email" and wait about half a second | One list request `?search=qa+admin` (spaces encoded), URL gets `search=qa+admin`; try `a&b` and confirm the request is `search=a%26b` (not splitting the query) |
| 5 | Open the throwaway admin (link in the name column) | `/users/<id>`: summary (Role "Admin (Support)"), "Login terakhir: belum pernah login", tables "Booking terbaru" and "Jejak aktivitas" (empty messages are fine); the panel "Sub-role admin" shows only "Support" ticked |
| 6 | Untick everything, click "Simpan sub-role" | "Pilih minimal satu sub-role admin.", no PATCH |
| 7 | Tick "Ops" too, click "Simpan sub-role" | Confirm box says the user's sessions are revoked immediately; no request yet. Click "Batal": box closes, no request. Click "Simpan sub-role" again, then "Ya, simpan sub-role": exactly one `PATCH /api/bff/admin/users/<id>/admin-roles` with `{"admin_roles":["support","ops"]}` (200); notice "Sub-role diperbarui. Sesi admin ini dicabut; ia harus login ulang."; the summary now shows "Admin (Support, Ops)" |
| 7a | (phase 4 addition) Tick a sub-role, click "Simpan sub-role" (confirm box open), then tick/untick another sub-role | EXPECTED: the confirm box closes (or lists the roles). Phase 4 QA-A found it stays open and "Ya, simpan sub-role" sends the NEW selection (defect, see `qa-A-report.md`); re-test after the fix |
| 8 | Open YOUR OWN row (`super_admin`, "(Anda)") | "Nonaktifkan" and "Tangguhkan" are disabled with the text "Anda tidak dapat menonaktifkan akun sendiri."; "Role baru" and "Ubah role" are disabled with "Anda tidak dapat mengubah role sendiri."; in "Sub-role admin" the "Super admin" box is ticked and disabled with "Anda tidak dapat mencabut super admin dari akun sendiri." (name editing stays available: do not save it) |
| 9 | Create a throwaway traveller via "Tambah pengguna" (role Traveller), open it | Detail page with all controls |
| 9a | Click "Nonaktifkan" | Confirm box: "Nonaktifkan <name>?" with "Sesi pengguna ini akan dicabut segera ..."; no request yet |
| 9b | Double-click "Ya, nonaktifkan" | Exactly ONE `PATCH /api/bff/admin/users/<id>` with `{"status":"inactive"}`; notice "Pengguna dinonaktifkan. Sesinya dicabut segera."; header block shows status Nonaktif; "Aktifkan" is now offered |
| 9c | Click "Aktifkan" | One PATCH `{"status":"active"}`, no confirm box, notice "Pengguna diaktifkan kembali." |
| 9d | Role baru = "Pemandu wisata", "Ubah role", then "Ya, ubah role" | One `PATCH .../role` with `{"role":"tour_guide"}`; notice about sessions revoked |
| 9e | Optional: set the traveller's role to Admin with sub-role "Finance" | Without ticking a sub-role: "Pilih minimal satu sub-role admin." and no request; with one: `PATCH .../role` `{"role":"admin","admin_roles":["finance"]}` |
| 10 | Navigate to `/users/00000000-0000-4000-8000-000000000000` | Red alert "Pengguna tidak ditemukan." |

## Steps as `ops` (permissions `users.read`, `users.write`; NO `admins.manage`)

Log out ("Keluar"), clear cookies, log in as `ops`.

| # | Action | Expected |
|---|--------|----------|
| 11 | Open `/users` | "Tambah pengguna" is visible, "Tambah admin" is NOT in the page (`browser_snapshot`/`browser_links` text) |
| 12 | Open the throwaway ADMIN from step 3 | Summary visible; NO "Nonaktifkan", "Tangguhkan", "Simpan nama", "Ubah role" or "Sub-role admin" panel; instead the note "Mengubah akun admin memerlukan izin admins.manage (super admin)." |
| 13 | Click "Tambah pengguna", create a fresh traveller (unique email, password of 10+ characters; expect "Akun dibuat: ..."), open it from the list (search its email). Do not reuse the step 9 account: its role was changed | Name, status and role controls are present; "Role baru" offers only "Traveller" and "Pemandu wisata" (no "Admin") with the note "Memberi atau mencabut akses admin memerlukan izin admins.manage (super admin)."; no "Sub-role admin" panel |
| 14 | Open your own (`ops`) row | Name editable; disable/role disabled with the reasons from step 8 |
| 15 | Direct request check (optional, `browser_evaluate` fetch): `PATCH /api/bff/admin/users/<admin id>` `{"name":"x"}` as `ops` against the THROWAWAY admin only | 403 `FORBIDDEN` with message "Anda tidak memiliki akses ke resource ini." (backend stays authoritative; phase 4 QA-A saw this exact text) |

## Steps as `support` or `finance` (permission `users.read` only)

| # | Action | Expected |
|---|--------|----------|
| 16 | Open `/users` and a user detail | List and detail load; no "Tambah ..." buttons; detail shows "Anda hanya memiliki akses baca untuk pengguna." and no edit controls |
| 17 | As `content` (no `users.read`), open `/users` and `/users/<id>` | "Tidak punya akses" for both (shell gate), no `/api/bff/admin/users` request |

## Extra data

Everything above uses accounts created through the UI (steps 3, 9 and 13), so no seed beyond the standard one is needed. "Booking terbaru" is
non-empty only for a user with bookings: open `traveller@trevora.test` read-only (do not edit it) to see the seeded booking (IDR amount
rendered as `Rp ...`) and its audit trail.
