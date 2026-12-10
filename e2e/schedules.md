# E2E: tour schedules (`/schedules`, `/schedules/<id>`)

Target, accounts, TOTP, Obscura prerequisite and the MFA budget (5 attempts per 5 minutes per admin, a code is not reusable within 90 s): see `e2e/auth.md`.
Run against a production build (`next start -p 3000`) or `npm run preview`. Never paste secrets from `.seed/state.json` into reports.
Browser users: `ops` (`schedules.read` + `schedules.write`), `finance`/`support`/`content` (`schedules.read` only: no actions), and a role without `schedules.read` for the gate check (none of the five sub-roles lacks it; every admin sub-role holds it, `content` included, so the "Tidak punya akses" gate cannot be seen on this area with a real role: skip the gate check).

DO NOT cancel or delete the SEEDED schedule "Tokyo City Tour (seed)" (`.seed/state.json` `catalog.scheduleId`): the seeded booking and payment depend on it. Every write below targets schedules created by the setup script.

Backend facts the UI is built around:
- `date`, `start_time`, `end_time` are destination-local strings and `timezone` is an IANA name; the page shows them as given ("2026-12-20 10:00-12:00 (Asia/Tokyo)") and never converts.
- Edit uses `PATCH /tour-schedules/{id}` (partial). The form offers title, description, date, start/end time, capacity, price, meeting point. Destination and currency are not offered (the backend rejects changing them once booked). Any PATCH on a past schedule is rejected with `SCHEDULE_IN_PAST`; `CAPACITY_BELOW_BOOKED`, `SCHEDULE_CLOSED` are mapped too.
- `POST /bookings` creates a `pending` booking (it holds seats). It becomes `awaiting_verification` when a payment proof is submitted and `confirmed` when an admin approves the payment.
- `GET .../registered-travellers` lists only `awaiting_verification`, `paid`, `confirmed` and `completed` bookings (display name, headcount, status; never contacts); `total_people` excludes `awaiting_verification`. A merely `pending` booking is NOT listed.
- Cancel (`POST .../cancel {reason}`, reason 3-255 chars) cancels EVERY active booking. Only `paid`/`confirmed` bookings get a refund (100%, pending, without destination account); `pending`/`awaiting_verification` bookings are cancelled with their open payment and no refund.
- Delete is refused with `SCHEDULE_HAS_ACTIVE_BOOKINGS` while any active booking exists. Publish needs a verified guide and a draft in the future.

## Data setup (once per run): 1 guide, 4 schedules, 3 travellers

Save the script as a file outside the repo (e.g. the scratchpad), run `node <file>` from the repo root with the backend and seed up. It logs in as `super_admin` ONCE (1 of the 5 MFA attempts) and reuses that session for every admin call (it only reads the super_admin login, `bankAccountId` and `catalog.destinationId` from `.seed/state.json`, and never touches pre-existing rows).
It prints `RUN` and a table. All titles carry the RUN tag; price is `Rp 500.000`, capacity 4, date today+25 days, 10:00-12:00 (destination time zone of "Tokyo (seed)": `Asia/Tokyo`).

| Schedule | Title | State | Content |
|----------|-------|-------|---------|
| A | `QA Sched A <RUN>` | draft | no bookings (edit / publish scenario) |
| B | `QA Sched B <RUN>` | published | traveller `Tia Alpha<RUN>` booking `confirmed` (payment approved) and traveller `Budi Beta<RUN>` booking `awaiting_verification` (proof submitted, not approved): booked 2 / 4 (cancel scenario) |
| C | `QA Sched C <RUN>` | draft | no bookings (delete scenario) |
| D | `QA Sched D <RUN>` | published | traveller `Citra Gamma<RUN>` booking `confirmed` (delete-refusal scenario) |

Expected travellers list for B: "Tia A." (Terkonfirmasi, 1 peserta) and "Budi B." (Menunggu verifikasi pembayaran, 1 peserta), "Total peserta: 1". For D: "Citra G.".

Endpoints used (checked against the backend handlers): `POST /admin/users`, `POST /auth/login`, `GET /me`, `PATCH /me/tourguide-profile`, `POST /me/tourguide-profile/verification`, `PATCH /admin/tourguides/{id}/verify`, `POST /uploads/presign` (+ direct PUT), `POST /tour-schedules`, `POST /tour-schedules/{id}/publish`, `POST /bookings`, `POST /bookings/{id}/payment-proofs`, `POST /admin/payments/{id}/approve`.

```js
// Run from the AplikasiAlbaAdminDash repo root: node <this file>.  LOCAL dev backend only.
// Reads .seed/state.json (super_admin login, bankAccountId, catalog.destinationId) and only CREATES new rows.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const { totp } = await import(pathToFileURL(resolve("scripts/totp.mjs")).href);
const API = process.env.TREVORA_API_BASE_URL ?? "http://localhost:8080/api/v1";
const state = JSON.parse(readFileSync(".seed/state.json", "utf8"));
const RUN = Date.now().toString(36); // unique per run: emails, titles and names carry it
const PRICE = 500000;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(method, path, { body, token, headers = {}, expect } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!(expect ? [].concat(expect).includes(res.status) : res.ok)) throw new Error(`${method} ${path} -> ${res.status} ${text}`);
  const json = text ? JSON.parse(text) : null;
  return json?.data !== undefined ? json.data : json;
}

// 1 of the 5 MFA attempts per 5 min for super_admin. A code replay (same 30 s window as a recent login) waits for the next window once.
async function superToken() {
  const { email, password, totpSecret } = state.admins.super_admin;
  const r = await call("POST", "/auth/login", { body: { identifier: email, password } });
  for (let attempt = 0; ; attempt++) {
    try {
      return (await call("POST", "/auth/mfa/verify", { body: { mfa_token: r.mfa_token, code: totp(totpSecret) } })).tokens.access_token;
    } catch (e) {
      if (attempt >= 1 || !String(e.message).includes("INVALID_TOTP")) throw e;
      await sleep(30_000 - (Date.now() % 30_000) + 1000);
    }
  }
}

async function newUser(SUPER, role, tag, name) {
  const email = `qa.${tag}.${RUN}@trevora.test`;
  const password = `Trevora-QA-${RUN}-Pw1!`;
  const u = await call("POST", "/admin/users", { token: SUPER, body: { role, name, email, password }, expect: 201 });
  const login = await call("POST", "/auth/login", { body: { identifier: email, password } });
  return { id: u.id, name, email, token: login.tokens.access_token };
}

async function upload(token, purpose) {
  const ps = await call("POST", "/uploads/presign", { token, body: { purpose, content_type: "image/png", size_bytes: PNG.length }, expect: [200, 201] });
  const put = await fetch(ps.upload_url, { method: "PUT", headers: { "Content-Type": "image/png" }, body: PNG });
  if (!put.ok) throw new Error(`storage PUT ${put.status}`);
  return ps.file_key;
}

async function newGuide(SUPER) {
  const g = await newUser(SUPER, "tour_guide", "sched-guide", `QA Sched Guide ${RUN}`);
  const me = await call("GET", "/me", { token: g.token });
  await call("PATCH", "/me/tourguide-profile", { token: g.token, body: { bio: "QA throwaway guide", experience_years: 3, languages: ["en", "id"], currency: "IDR" } });
  await call("POST", "/me/tourguide-profile/verification", {
    token: g.token,
    body: { documents: [{ type: "id_card", file_key: await upload(g.token, "guide_kyc") }], bank_account: { bank_name: "BCA", account_number: "1234567890", account_holder: g.name } },
  });
  await call("PATCH", `/admin/tourguides/${me.profile.id}/verify`, { token: SUPER, body: { verification_status: "verified" } });
  return g;
}

async function newSchedule(guide, letter, publish) {
  const date = new Date(Date.now() + 25 * 86400_000).toISOString().slice(0, 10);
  const sc = await call("POST", "/tour-schedules", {
    token: guide.token,
    expect: 201,
    body: { destination_id: state.catalog.destinationId, title: `QA Sched ${letter} ${RUN}`, date, start_time: "10:00", end_time: "12:00", capacity: 4, price: PRICE, meeting_point: "QA Point" },
  });
  if (publish) {
    await call("POST", `/tour-schedules/${sc.id}/publish`, { token: guide.token });
    sc.status = "published"; // the create response says draft; print the real state
  }
  return sc;
}

// New traveller -> booking (pending) -> payment proof (awaiting_verification) -> optionally admin approval (confirmed).
async function booking(SUPER, scheduleId, firstName, lastName, approve) {
  const t = await newUser(SUPER, "traveller", `trav-${lastName.toLowerCase()}`, `${firstName} ${lastName}${RUN}`);
  const { booking: b } = await call("POST", "/bookings", { token: t.token, body: { tour_schedule_id: scheduleId, participant_count: 1 }, expect: 201 });
  const payment = await call("POST", `/bookings/${b.id}/payment-proofs`, {
    token: t.token,
    headers: { "Idempotency-Key": `qa-${RUN}-${lastName}` },
    expect: [200, 201],
    body: { bank_account_id: state.bankAccountId, file_key: await upload(t.token, "payment_proof"), sender_name: t.name, sender_bank: "Mandiri", transferred_amount: PRICE, transfer_date: new Date().toISOString().slice(0, 10) },
  });
  if (approve) await call("POST", `/admin/payments/${payment.id}/approve`, { token: SUPER, body: { note: `qa ${RUN}` } });
  return { traveller: t.name, bookingId: b.id, status: approve ? "confirmed" : "awaiting_verification" };
}

const SUPER = await superToken();
const guide = await newGuide(SUPER);
const A = await newSchedule(guide, "A", false);
const B = await newSchedule(guide, "B", true);
const C = await newSchedule(guide, "C", false);
const D = await newSchedule(guide, "D", true);
const bookings = [
  { schedule: "B", ...(await booking(SUPER, B.id, "Tia", "Alpha", true)) },
  { schedule: "B", ...(await booking(SUPER, B.id, "Budi", "Beta", false)) },
  { schedule: "D", ...(await booking(SUPER, D.id, "Citra", "Gamma", true)) },
];
console.log(`run ${RUN}`);
console.table([A, B, C, D].map((s) => ({ title: s.title, id: s.id, status: s.status })));
console.table(bookings);
```

If a call fails midway, fix the cause and simply re-run: each run uses fresh unique rows.

## Steps (browser, `mcp__obscura__*`)

Find your schedules by the `<RUN>` tag in their title.

| # | Action | Expected |
|---|--------|----------|
| 1 | Log in as `ops`, navigate `/schedules` | Heading "Jadwal Tour"; table "Daftar jadwal tour" with columns Tour guide, Judul, Destinasi, "Waktu (lokal destinasi)", "Terisi / kapasitas", Harga, Status; your rows show `Rp 500.000`, guide `QA Sched Guide <RUN>`, time "<date> 10:00-12:00 (Asia/Tokyo)", B "2 / 4" "Dipublikasikan", A "0 / 4" "Draft"; the seeded schedule shows `Rp 1.500.000` |
| 2 | Navigate `/schedules?status=draft&upcoming=true` (the filter form is local state: "Terapkan" does NOT rewrite the URL) | Filter "Status" = "Draft", checkbox "Hanya yang akan datang" checked; only drafts listed (A and C among them); request `GET /api/bff/admin/tour-schedules?status=draft&upcoming=true&page=1&per_page=20`. `?status=bogus&date=tomorrow` sends neither |
| 3 | Set "Tanggal" and click "Terapkan" | Exactly one new request with `date=YYYY-MM-DD`, page reset to 1 |
| 4 | Click the title link of schedule C | `/schedules/<id>`; heading "QA Sched C <RUN>"; details; "Peserta terdaftar" table with "Belum ada peserta terdaftar."; network: one `GET /api/bff/tour-schedules/<id>` and one `GET .../registered-travellers` only |
| 5 | Open schedule B | "Peserta terdaftar": rows "Tia A." (1 peserta, "Terkonfirmasi") and "Budi B." (1 peserta, "Menunggu verifikasi pembayaran"); text "Total peserta: 1 (belum termasuk yang menunggu verifikasi pembayaran)"; no emails/phones anywhere. Schedule D lists only "Citra G." |
| 6 | As `ops` on draft schedule A: buttons "Ubah jadwal", "Publikasikan", "Batalkan jadwal", "Hapus jadwal" | All four visible. On published B: no "Publikasikan". |
| 7 | A: click "Ubah jadwal", change Kapasitas to `0` / `501` / `abc`, then Harga `0` / `1500.5`, Jam selesai earlier than Jam mulai, Judul `ab`; save each | Alert for each; no `PATCH` request |
| 8 | A: save with nothing changed | Alert "Tidak ada perubahan untuk disimpan."; no request |
| 9 | A: change Judul to "QA Sched A2 <RUN>" and Harga to `550000`, double-click "Simpan perubahan" | Exactly one `PATCH /api/bff/tour-schedules/<id>` with body `{"title":"QA Sched A2 <RUN>","price":550000}`; notice "Jadwal diperbarui."; page shows the new title and `Rp 550.000` |
| 10 | B (booked 2): "Ubah jadwal", set Kapasitas `1`, save | Alert "Kapasitas tidak boleh di bawah jumlah peserta terdaftar (2)." before any request; then Kapasitas `2` is accepted (one `PATCH` with `{"capacity":2}`) |
| 11 | A: double-click "Publikasikan" | Exactly one `POST .../publish`; notice "Jadwal dipublikasikan."; status "Dipublikasikan"; button gone |
| 12 | B: "Batalkan jadwal" | Dialog "Batalkan jadwal tour ini?" explains booking cancellation and "direfund 100%"; field "Alasan pembatalan ..." |
| 13 | Click "Ya, batalkan jadwal" with the reason empty, then `ab` | Alert "Alasan pembatalan harus 3 sampai 255 karakter."; no `POST .../cancel`. "Batal" closes the dialog |
| 14 | Type `Cuaca buruk`, double-click "Ya, batalkan jadwal" | Exactly one `POST /api/bff/tour-schedules/<id>/cancel` body `{"reason":"Cuaca buruk"}`; notice "Jadwal dibatalkan. Booking aktif dibatalkan dan direfund 100%."; status "Dibatalkan", reason shown; Ubah/Publikasikan/Batalkan buttons gone. API check: Tia's booking `cancelled` and ONE pending refund of `Rp 500.000` (100%, without destination account) visible to `finance` in `/refunds?status=pending` (Rekening "Belum diisi"); Budi's booking `cancelled` with NO refund (it was never paid) |
| 15 | C: "Hapus jadwal" then "Batal"; again "Hapus jadwal" and double-click "Ya, hapus jadwal" | One `DELETE /api/bff/tour-schedules/<id>`; redirected to `/schedules`; C no longer listed; going "Back" does not show C's stale detail |
| 16 | D (active booking): "Hapus jadwal", "Ya, hapus jadwal" | Alert "Jadwal masih memiliki booking aktif."; stays on the page; D still listed |
| 17 | Log out, log in as `finance` (also try `support`), open `/schedules` and a schedule | List and details and travellers visible; NO "Ubah jadwal", "Publikasikan", "Batalkan jadwal", "Hapus jadwal" |
| 18 | Direct API check as `finance`: `DELETE /tour-schedules/<id of D>` (no extra MFA needed: from the finance browser session run `fetch('/api/bff/tour-schedules/<id of D>', {method:'DELETE'})`) | `403 FORBIDDEN` (backend remains authoritative) |
| 19 | Navigate `/schedules/00000000-0000-4000-8000-000000000000` as `ops` | Alert "Jadwal tour tidak ditemukan." |
| 20 | (Not run by the wave QA agents: stopping the backend is forbidden for them; run by hand.) Backend failure: `scripts/dev-backend.sh stop`, click "Terapkan" | Alert "Server tidak dapat dihubungi. Coba lagi nanti." with "Coba lagi"; at most 2 requests then none; restart and click "Coba lagi": exactly one new request, table back |
| 21 | Phone width (375 px) on `/schedules` and a detail page | No horizontal page scroll (the table scrolls inside its own container) |
