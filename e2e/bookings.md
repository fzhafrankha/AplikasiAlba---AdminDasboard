# E2E: bookings (`/bookings`, `/bookings/<id>`)

Target, accounts, TOTP, Obscura prerequisite and the MFA budget (5 attempts per 5 minutes per admin, a code is not reusable within 90 s):
see `e2e/auth.md`. Run against a production build (`next start -p 3000`) or `npm run preview`; Obscura does not hydrate `next dev`.
Browser users: `ops` (has `bookings.read` + `bookings.cancel`), `support` and `finance` (both `bookings.read` only), `content` (no bookings access).
Do the API data setup with `super_admin` so every browser login keeps its own MFA budget. Never paste secrets from `.seed/state.json` into reports.

Backend facts the UI is built around (code: `internal/booking/service.go`):
- `POST /bookings/{id}/cancel` REQUIRES `reason` (3-255 chars); the body is `{ "reason": "...", "refund_percent"?: 0-100 }`.
- Admin cancel of a PAID/CONFIRMED booking refunds 100% (`admin_cancelled:100%`) unless `refund_percent` is sent. The tiered refund policy
  (`GET /admin/settings` -> `refund_policy`) applies only to cancellations by the traveller; the panel shows it as reference.
- Cancelling a PENDING/AWAITING_VERIFICATION booking refunds nothing (and `refund_percent` is ignored: the field is hidden there).
- Only pending, awaiting_verification, paid, confirmed can be cancelled; the button is hidden for every other status.

## Data setup (script; every destructive step gets its OWN throwaway booking)

The seeded booking is tied to the seeded SUBMITTED payment (other areas' e2e use it): never cancel it. The seeded traveller cannot hold two active
bookings on one schedule (`409 DUPLICATE_BOOKING`), so the script below creates one schedule per booking. Save it OUTSIDE the repo
(e.g. `/tmp/qa-bookings-data.mjs`) and run it from the repo root: `node /tmp/qa-bookings-data.mjs`. It performs ONE `super_admin` MFA login (budget: 1 of 5),
logs in the seeded guide and traveller, uses a unique `RUN` tag in every schedule title, and prints the ids. If it fails with `INVALID_TOTP` it waits for the next
30 s window once; if the whole run is interrupted, re-running only adds more throwaway rows.

| Booking | State | Consumed by |
|---------|-------|-------------|
| R | paid (`confirmed`), 2 participants | steps 5-8 (read only) and step 10 (cancel, default 100%) |
| T | paid (`confirmed`) | step 9 (cancel with override `0`) |
| P | paid (`confirmed`), never cancelled | step 13 (cancel button must be absent for `support`/`finance`) |
| Q | `pending` (unpaid) | step 11 (cancel) |
| Q2 | `pending` (unpaid) | step 12 (stale tab; cancelled through the API first) |

```js
// QA data for e2e/bookings.md. Run from the repo root: node /path/to/qa-bookings-data.mjs
// Creates throwaway rows only (unique RUN tag, one schedule per booking); never touches existing rows.
// Needs the backend (scripts/dev-backend.sh start), `npm run seed` done (.seed/state.json) and ONE super_admin MFA login.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const { totp } = await import(pathToFileURL(join(process.cwd(), "scripts/totp.mjs")).href);
const API = process.env.TREVORA_API_BASE_URL ?? "http://localhost:8080/api/v1";
const state = JSON.parse(readFileSync(join(process.cwd(), ".seed/state.json"), "utf8"));
const RUN = Date.now().toString(36);
const PRICE = 1500000;
const PARTICIPANTS = 2;
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(method, path, { body, token, headers = {}, expect } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!(expect ? [].concat(expect).includes(res.status) : res.ok)) {
    throw new Error(`${method} ${path} -> ${res.status} ${text}`);
  }
  return json?.data !== undefined ? json.data : json;
}

async function userLogin(c) {
  return (await call("POST", "/auth/login", { body: { identifier: c.email, password: c.password } })).tokens.access_token;
}

// One super_admin login. If the current TOTP code was used in the last 90 s the backend rejects it:
// the script then waits for the next 30 s window once.
async function superLogin() {
  const admin = state.admins.super_admin;
  const r = await call("POST", "/auth/login", { body: { identifier: admin.email, password: admin.password } });
  for (let attempt = 0; ; attempt++) {
    try {
      const v = await call("POST", "/auth/mfa/verify", { body: { mfa_token: r.mfa_token, code: totp(admin.totpSecret) } });
      return v.tokens.access_token;
    } catch (e) {
      if (attempt >= 1 || !String(e.message).includes("INVALID_TOTP")) throw e;
      await sleep(30_000 - (Date.now() % 30_000) + 500);
    }
  }
}

const SUPER = await superLogin();
const TRAV = await userLogin(state.traveller);
const GUIDE = await userLogin(state.guide);

async function presign(token, purpose) {
  const ps = await call("POST", "/uploads/presign", { token, body: { purpose, content_type: "image/png", size_bytes: PNG.length }, expect: 201 });
  const put = await fetch(ps.upload_url, { method: "PUT", headers: { "Content-Type": "image/png" }, body: PNG });
  if (!put.ok) throw new Error(`storage PUT failed: ${put.status}`);
  return ps.file_key;
}

// The seeded traveller can hold only ONE active booking per schedule (409 DUPLICATE_BOOKING),
// so every booking gets its own schedule.
async function schedule(label, daysAhead) {
  const date = new Date(Date.now() + daysAhead * 86400_000).toISOString().slice(0, 10);
  const s = await call("POST", "/tour-schedules", {
    token: GUIDE,
    expect: 201,
    body: {
      destination_id: state.catalog.destinationId, title: `QA ${RUN} ${label}`, date, start_time: "09:00", end_time: "17:00",
      capacity: 3, price: PRICE, meeting_point: "Shibuya Station", meeting_point_lat: 35.658, meeting_point_lng: 139.7016,
    },
  });
  await call("POST", `/tour-schedules/${s.id}/publish`, { token: GUIDE });
  return s.id;
}

async function booking(label, daysAhead, { paid }) {
  const scheduleId = await schedule(label, daysAhead);
  const created = await call("POST", "/bookings", { token: TRAV, body: { tour_schedule_id: scheduleId, participant_count: PARTICIPANTS }, expect: 201 });
  const id = created.booking.id;
  if (paid) {
    const payment = await call("POST", `/bookings/${id}/payment-proofs`, {
      token: TRAV,
      headers: { "Idempotency-Key": `qa-${RUN}-${label}` },
      expect: [200, 201],
      body: {
        bank_account_id: state.bankAccountId,
        file_key: await presign(TRAV, "payment_proof"),
        sender_name: state.traveller.name ?? "QA Traveller",
        sender_bank: "Mandiri",
        transferred_amount: PRICE * PARTICIPANTS,
        transfer_date: new Date().toISOString().slice(0, 10),
      },
    });
    await call("POST", `/admin/payments/${payment.id}/approve`, { token: SUPER, body: { note: `qa ${RUN}` } });
  }
  return id;
}

// R: steps 5-8 and 10 (cancel, default refund). T: step 9 (override 0). P: step 13 (never cancelled).
// Q: step 11 (unpaid cancel). Q2: step 12 (stale tab).
const out = {
  run: RUN,
  R: await booking("R", 25, { paid: true }),
  T: await booking("T", 30, { paid: true }),
  P: await booking("P", 35, { paid: true }),
  Q: await booking("Q", 40, { paid: false }),
  Q2: await booking("Q2", 45, { paid: false }),
};
console.log(JSON.stringify(out, null, 2));
```

## Steps (browser, `mcp__obscura__*`)

Wrap `window.fetch` with `browser_evaluate` (counter per URL) before the steps that count requests; the network log is cumulative per page load.

| # | Action | Expected |
|---|--------|----------|
| 1 | Log in as `ops`, open `/bookings` | Heading "Pemesanan"; form "Filter pemesanan"; table "Daftar pemesanan" with the seeded booking (status "Menunggu verifikasi" or as seeded) and the script bookings (titles `QA <RUN> R`, `T`, `P`, `Q`, `Q2`); Total column rendered `Rp 1.500.000`-style (never a float); traveller name shown; the page text has no passport or phone number |
| 2 | Open `/bookings?status=confirmed&date_from=2026-01-01` | Filter "Status" shows "Dikonfirmasi"; one `GET /api/bff/admin/bookings?status=confirmed&date_from=2026-01-01&page=1&per_page=20`; only confirmed rows. `?status=bogus` -> filter "Semua", no `status` in the request |
| 3 | Type `a b;c` in "ID traveller", click "Terapkan" | Alert "Isian tidak valid: ID traveller."; no new request |
| 4 | Filter by status "Dibatalkan", then Reset | Reset shows all rows again (a request without `status`; react-query serves it from cache when the unfiltered list was already loaded in this page, so no new request is not a defect) |
| 5 | Click "Detail" on booking R | URL `/bookings/<R>`; facts: status "Dikonfirmasi", payment "Dibayar", participants 2, unit price and total via Money, traveller name, schedule title/date, guide name. No passport/phone anywhere. Button "Batalkan booking" visible |
| 6 | Click "Batalkan booking" | Panel "Batalkan booking ini?" shows "Refund default pembatalan oleh admin: 100% ..." with the booking total, the sentence about the pending refund / traveller account, and (after a moment) "Kebijakan refund untuk pembatalan oleh traveller" with the tiers from `GET /api/bff/admin/settings` (one such request). No `POST` yet |
| 7 | Click "Ya, batalkan booking" with the reason empty, then with `ab` | Alert about "Alasan pembatalan wajib diisi (3-255 karakter)."; no POST in the network log |
| 8 | Reason `QA sengketa`, "Persentase refund" = `101`, then `-1`, `1.5`, `abc` | Alert "Persentase refund harus bilangan bulat 0-100."; no POST each time |
| 9 | On T: reason `QA 0 persen`, percent `0`: the panel says "Refund yang dibuat: 0% (tidak ada refund yang dicatat)"; confirm | POST body is exactly `{"reason":"QA 0 persen","refund_percent":0}`; API check: no refund row for that booking |
| 10 | On R: reason `QA batal`, percent EMPTY, double-click "Ya, batalkan booking" | Exactly ONE `POST /api/bff/bookings/<R>/cancel` with body `{"reason":"QA batal"}` (no `refund_percent` key); notice "Booking dibatalkan. Traveller sudah diberi tahu."; detail refreshes: status "Dibatalkan", "Dibatalkan oleh" Admin, the reason shown; button gone. API check: a refund `pending` of 100% with `account_provided=false` (finance sees it at `/refunds`); audit `booking.cancelled` |
| 11 | Open `/bookings/<Q>` (pending, unpaid): "Batalkan booking", reason `QA unpaid`, confirm | Panel says the booking is unpaid, no refund, proofs are rejected; there is NO "Persentase refund" field; the cancel POST body is exactly `{"reason":"QA unpaid"}`; Q ends "Dibatalkan" (Q2 is NOT touched here) |
| 12 | Stale tab on Q2 (a different booking from step 11): open `/bookings/<Q2>` and its panel (reason `QA stale`), cancel Q2 through the API as the seeded traveller (`POST /bookings/<Q2>/cancel` with `{"reason":"qa api"}`, traveller token), then confirm in the browser | Alert "Status booking tidak memungkinkan aksi ini."; exactly one POST; no crash |
| 13 | Log out, log in as `support`, open `/bookings` and `/bookings/<P>` (paid, cancellable) | Both visible; NO "Batalkan booking" button on any booking. Repeat as `finance` (also `bookings.read` only): same |
| 14 | Log in as `content`, open `/bookings` and `/bookings/abc` | Both show "Tidak punya akses"; no `/api/bff/admin/bookings` or `/api/bff/bookings/...` request. As `ops`, `/bookings/<random-uuid>` shows the alert "Booking tidak ditemukan." |
| 15 | (Not run by the wave QA agents: stopping the backend is forbidden for them; run by hand.) Backend failure: `scripts/dev-backend.sh stop`, reload `/bookings` | Alert "Server tidak dapat dihubungi. Coba lagi nanti." with "Coba lagi"; at most 2 list requests (one retry) then none; restart the backend, click "Coba lagi": one new request, table back |
