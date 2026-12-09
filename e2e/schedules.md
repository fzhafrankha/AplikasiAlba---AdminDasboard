# E2E: tour schedules (`/schedules`, `/schedules/<id>`)

Target, accounts, TOTP, Obscura prerequisite and the MFA budget (5 attempts per 5 minutes per admin, a code is not reusable within 90 s): see `e2e/auth.md`.
Run against a production build (`next start -p 3000`) or `npm run preview`. Never paste secrets from `.seed/state.json` into reports.
Browser users: `ops` (`schedules.read` + `schedules.write`), `finance`/`support`/`content` (`schedules.read` only: no actions), and a role without `schedules.read` for the gate check (none of the five sub-roles lacks it; use an admin with no sub-role created via `POST /admin/users` if the gate must be seen, otherwise skip step 14).

DO NOT cancel or delete the SEEDED schedule "Tokyo City Tour (seed)" (`.seed/state.json` `catalog.scheduleId`): the seeded booking and payment depend on it. Use the throwaway schedules below for every write.

Backend facts the UI is built around:
- `date`, `start_time`, `end_time` are destination-local strings and `timezone` is an IANA name; the page shows them as given ("2026-12-20 09:00-17:00 (Asia/Tokyo)") and never converts.
- Edit uses `PATCH /tour-schedules/{id}` (partial). The form offers title, description, date, start/end time, capacity, price, meeting point. Destination and currency are not offered (the backend rejects changing them once booked). Any PATCH on a past schedule is rejected with `SCHEDULE_IN_PAST`; `CAPACITY_BELOW_BOOKED`, `SCHEDULE_CLOSED` are mapped too.
- Cancel (`POST .../cancel {reason}`, reason 3-255 chars) cancels EVERY active booking with a 100% refund. Delete is refused with `SCHEDULE_HAS_ACTIVE_BOOKINGS` while bookings are active. Publish needs a verified guide and a draft in the future.
- `GET .../registered-travellers` returns only display name, headcount and status.

## Data setup (throwaway schedules). API base `http://localhost:8080/api/v1`, guide login from `.seed/state.json` (`guide.email`/`guide.password`)

| # | Call (guide token: `POST /auth/login {identifier, password}`) | Result |
|---|------|--------|
| S1 | `POST /tour-schedules` `{ "destination_id": "<catalog.destinationId>", "title": "QA Throwaway A", "date": "<today+25d>", "start_time": "10:00", "end_time": "12:00", "capacity": 4, "price": 500000, "meeting_point": "QA Point" }` | Draft schedule A |
| S2 | Same with title "QA Throwaway B", then `POST /tour-schedules/<id>/publish` | Published schedule B (cancel scenario) |
| S3 | Same with title "QA Throwaway C" (draft; delete scenario) | Draft schedule C |
| S4 (needs extra data) | Book schedule B as the seeded traveller (`POST /bookings { tour_schedule_id, participant_count: 1 }`, see `scripts/seed.mjs`) | B has a registered traveller ("Tia T." style name) and a booking that the cancel will refund |

## Steps (browser, `mcp__obscura__*`)

| # | Action | Expected |
|---|--------|----------|
| 1 | Log in as `ops`, navigate `/schedules` | Heading "Jadwal Tour"; table "Daftar jadwal tour" with columns Tour guide, Judul, Destinasi, "Waktu (lokal destinasi)", "Terisi / kapasitas", Harga, Status; seeded schedule shows `Rp 1.500.000`, "Dipublikasikan", guide "Alex Tanaka", time like "2026-.. 09:00-17:00 (Asia/Tokyo)" |
| 2 | Navigate `/schedules?status=draft&upcoming=true` | Filter "Status" = "Draft", checkbox "Hanya yang akan datang" checked; only drafts listed; request `GET /api/bff/admin/tour-schedules?status=draft&upcoming=true&page=1&per_page=20`. `?status=bogus&date=tomorrow` sends neither |
| 3 | Set "Tanggal" and click "Terapkan" | Exactly one new request with `date=YYYY-MM-DD`, page reset to 1 |
| 4 | Click the title link of schedule C | `/schedules/<id>`; heading "QA Throwaway C"; details; "Peserta terdaftar" table with "Belum ada peserta terdaftar."; network: one `GET /api/bff/tour-schedules/<id>` and one `GET .../registered-travellers` only |
| 5 | Open schedule B (after S4) | "Peserta terdaftar": the traveller's display name, jumlah peserta 1, status; "Total peserta: ..."; no emails/phones anywhere |
| 6 | As `ops` on draft schedule A: buttons "Ubah jadwal", "Publikasikan", "Batalkan jadwal", "Hapus jadwal" | All four visible. On published B: no "Publikasikan". |
| 7 | A: click "Ubah jadwal", change Kapasitas to `0` / `501` / `abc`, then Harga `0` / `1500.5`, Jam selesai earlier than Jam mulai, Judul `ab`; save each | Alert for each; no `PATCH` request |
| 8 | A: save with nothing changed | Alert "Tidak ada perubahan untuk disimpan."; no request |
| 9 | A: change Judul to "QA Throwaway A2" and Harga to `550000`, double-click "Simpan perubahan" | Exactly one `PATCH /api/bff/tour-schedules/<id>` with body `{"title":"QA Throwaway A2","price":550000}`; notice "Jadwal diperbarui."; page shows the new title and `Rp 550.000` |
| 10 | B (with S4): click "Ubah jadwal", set Kapasitas below 1 (the registered headcount is 1) is not possible with `0`; set Kapasitas `1`, save | Allowed (capacity 1 = booked); for a value below booked the UI says "Kapasitas tidak boleh di bawah jumlah peserta terdaftar (N)." before any request |
| 11 | A: double-click "Publikasikan" | Exactly one `POST .../publish`; notice "Jadwal dipublikasikan."; status "Dipublikasikan"; button gone |
| 12 | B: "Batalkan jadwal" | Dialog "Batalkan jadwal tour ini?" explains booking cancellation and "direfund 100%"; field "Alasan pembatalan ..." |
| 13 | Click "Ya, batalkan jadwal" with the reason empty, then `ab` | Alert "Alasan pembatalan harus 3 sampai 255 karakter."; no `POST .../cancel`. "Batal" closes the dialog |
| 14 | Type `Cuaca buruk`, double-click "Ya, batalkan jadwal" | Exactly one `POST /api/bff/tour-schedules/<id>/cancel` body `{"reason":"Cuaca buruk"}`; notice "Jadwal dibatalkan. Booking aktif dibatalkan dan direfund 100%."; status "Dibatalkan", reason shown; Ubah/Publikasikan/Batalkan buttons gone. API check (S4): booking `cancelled`, a pending refund of 100% for finance (see e2e/refunds.md) |
| 15 | C: "Hapus jadwal" then "Batal"; again "Hapus jadwal" and double-click "Ya, hapus jadwal" | One `DELETE /api/bff/tour-schedules/<id>`; redirected to `/schedules`; C no longer listed. On a schedule with an active booking (the seeded one: DO NOT confirm; only read the dialog text and press "Batal") |
| 16 | Delete refusal (needs S4 on a fresh published schedule D with a booking, do not cancel it first) | After confirming: alert "Jadwal masih memiliki booking aktif."; stays on the page |
| 17 | Log out, log in as `finance` (also try `support`), open `/schedules` and a schedule | List and details and travellers visible; NO "Ubah jadwal", "Publikasikan", "Batalkan jadwal", "Hapus jadwal" |
| 18 | Direct API check as `finance`: `DELETE /tour-schedules/<id>` | `403` (backend remains authoritative) |
| 19 | Navigate `/schedules/00000000-0000-4000-8000-000000000000` as `ops` | Alert "Jadwal tour tidak ditemukan." |
| 20 | Backend failure: `scripts/dev-backend.sh stop`, click "Terapkan" | Alert "Server tidak dapat dihubungi. Coba lagi nanti." with "Coba lagi"; at most 2 requests then none; restart and click "Coba lagi": exactly one new request, table back |
| 21 | Phone width (375 px) on `/schedules` and a detail page | No horizontal page scroll (the table scrolls inside its own container) |
