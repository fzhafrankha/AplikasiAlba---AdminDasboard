# E2E: payouts (`/payouts`)

Target, accounts, TOTP, Obscura prerequisite and MFA budget: see `e2e/auth.md` (production build or `npm run preview`; 5 MFA attempts per 5 minutes per admin).
Browser user: `finance` (has `payouts.write`). The data script below logs in as `super_admin` through the API (1 MFA attempt), so the browser login keeps its own budget.

## Data isolation (safe to run in any order, any number of times)

This doc does NOT use `payments.submittedId`, `bookings.*`, the seeded schedule, or any pre-existing booking/payment/earning/guide, and it never UPDATEs or DELETEs a row it did not create.
The script below creates its own throwaway chain, unique per run (`RUN` = base36 timestamp in every email and title): a NEW verified guide ("QA Guide <RUN>"), a NEW published schedule
("QA Payout Tour <RUN>"), a NEW traveller with a booking and an approved payment. The only time-travel statement (section "Time travel") targets that one schedule by its unique id AND title.
From `.seed/state.json` the script only READS the `super_admin` login, `bankAccountId` and `catalog.destinationId` (read-only references). It does not depend on `e2e/refunds.md`
or `e2e/payments.md` or their order. Because the guide is new, "Buat payout" bundles ONLY this run's earning (no other guide's or run's money is touched). Other guides' balances from other runs may be
listed on the page: act only on the row named "QA Guide <RUN>".

## When does a balance exist? (backend rule)

A guide earning starts `pending` when a payment is approved and becomes `available` only when BOTH hold (`internal/payment/service.go EarningsAvailable`,
`internal/booking/service.go CompleteFinishedTours`, job `booking-complete-tours`, cron `*/15 * * * *`): (1) the schedule has ended (`tour_schedules.ends_at < now`, status `published`/`full`),
so the booking becomes `completed`; (2) there is no `pending` refund on that booking. The new schedule is in the future, hence the time travel below, applied ONLY to the throwaway schedule.

## Data setup (once per run)

Save the script as a file outside the repo (e.g. the scratchpad), run `node <file>` from the repo root with the backend and seed up (about 30 s). It prints JSON with `run`, `guide`, `scheduleId`, `title`.
Endpoints used (checked against the backend handlers): `POST /admin/users`, `POST /auth/login`, `GET /me`, `PATCH /me/tourguide-profile`, `POST /me/tourguide-profile/verification`,
`PATCH /admin/tourguides/{id}/verify`, `POST /uploads/presign` (+ direct PUT), `POST /tour-schedules`, `POST /tour-schedules/{id}/publish`, `POST /bookings`, `POST /bookings/{id}/payment-proofs`, `POST /admin/payments/{id}/approve`.

```js
// Run from the AplikasiAlbaAdminDash repo root: node <this file>.  LOCAL dev backend only.
// Reads .seed/state.json (super_admin login, bankAccountId, catalog.destinationId) and only CREATES new rows.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const { totp } = await import(pathToFileURL(resolve("scripts/totp.mjs")).href);
const API = process.env.TREVORA_API_BASE_URL ?? "http://localhost:8080/api/v1";
const state = JSON.parse(readFileSync(".seed/state.json", "utf8"));
const RUN = Date.now().toString(36); // unique per run: emails, titles and reasons carry it
const PRICE = 1500000;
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
  const g = await newUser(SUPER, "tour_guide", "guide", `QA Guide ${RUN}`);
  const me = await call("GET", "/me", { token: g.token });
  await call("PATCH", "/me/tourguide-profile", { token: g.token, body: { bio: "QA throwaway guide", experience_years: 3, languages: ["en", "id"], currency: "IDR" } });
  await call("POST", "/me/tourguide-profile/verification", {
    token: g.token,
    body: { documents: [{ type: "id_card", file_key: await upload(g.token, "guide_kyc") }], bank_account: { bank_name: "BCA", account_number: "1234567890", account_holder: g.name } },
  });
  await call("PATCH", `/admin/tourguides/${me.profile.id}/verify`, { token: SUPER, body: { verification_status: "verified" } });
  return g;
}

async function newSchedule(guide, title) {
  const date = new Date(Date.now() + 20 * 86400_000).toISOString().slice(0, 10);
  const sc = await call("POST", "/tour-schedules", {
    token: guide.token,
    expect: 201,
    body: { destination_id: state.catalog.destinationId, title, date, start_time: "09:00", end_time: "17:00", capacity: 10, price: PRICE, meeting_point: "Shibuya Station", meeting_point_lat: 35.658, meeting_point_lng: 139.7016 },
  });
  await call("POST", `/tour-schedules/${sc.id}/publish`, { token: guide.token });
  return sc;
}

// New traveller -> booking -> payment proof -> admin approval (payment paid, booking confirmed, guide earning pending).
async function paidBooking(SUPER, scheduleId, tag) {
  const t = await newUser(SUPER, "traveller", tag, `QA Traveller ${tag} ${RUN}`);
  const { booking } = await call("POST", "/bookings", { token: t.token, body: { tour_schedule_id: scheduleId, participant_count: 1 }, expect: 201 });
  const payment = await call("POST", `/bookings/${booking.id}/payment-proofs`, {
    token: t.token,
    headers: { "Idempotency-Key": `qa-${RUN}-${tag}` },
    expect: [200, 201],
    body: { bank_account_id: state.bankAccountId, file_key: await upload(t.token, "payment_proof"), sender_name: t.name, sender_bank: "Mandiri", transferred_amount: PRICE, transfer_date: new Date().toISOString().slice(0, 10) },
  });
  await call("POST", `/admin/payments/${payment.id}/approve`, { token: SUPER, body: { note: `qa ${RUN}` } });
  return { bookingId: booking.id, paymentId: payment.id };
}

const SUPER = await superToken();
const guide = await newGuide(SUPER);
const title = `QA Payout Tour ${RUN}`;
const sc = await newSchedule(guide, title);
const b = await paidBooking(SUPER, sc.id, "P");
console.log(JSON.stringify({ run: RUN, guide: guide.name, scheduleId: sc.id, title, bookingId: b.bookingId, paymentId: b.paymentId }, null, 2));
```

## Time travel (needs extra time; LOCAL dev DB only)

Dev DB as configured by `scripts/dev-backend.sh` (`DATABASE_URL=mysql://trevora:trevora@127.0.0.1:3306/trevora`): host `127.0.0.1`, port `3306`, user `trevora`, password `trevora`, database `trevora`. These statements are for the local dev database only.
Replace `<RUN>` and `<scheduleId>` with the values the script printed.

1. SELECT first, it must return exactly ONE row (your throwaway schedule, status `published`, `starts_at` about 20 days ahead); if not, stop:
   `mysql -h127.0.0.1 -P3306 -utrevora -ptrevora trevora -e "SELECT id, title, status, starts_at, ends_at FROM tour_schedules WHERE title = 'QA Payout Tour <RUN>' AND id = '<scheduleId>';"`
2. Then, and only then, move that one schedule into the past (UTC, so the time zone of the DB session does not matter); it must report 1 row affected:
   `mysql -h127.0.0.1 -P3306 -utrevora -ptrevora trevora -e "UPDATE tour_schedules SET starts_at = UTC_TIMESTAMP() - INTERVAL 3 DAY, ends_at = UTC_TIMESTAMP() - INTERVAL 2 DAY WHERE id = '<scheduleId>' AND title = 'QA Payout Tour <RUN>' LIMIT 1;"`
3. Wait for the next quarter hour (job `booking-complete-tours`, `*/15`, up to 15 minutes). Verify: `GET /admin/payouts/available` (any admin token with `payouts.write`, e.g. super_admin) contains a row with `guide_name` "QA Guide <RUN>", `currency` "IDR", `earnings_count` 1 and `amount` = Rp 1.500.000 minus the commission. Until it appears, steps 2-14 are BLOCKED(waiting), not failed.

No restore statement is needed: the schedule, booking, payment, earning and payouts are all throwaway rows of this run. Do not run the UPDATE against any other schedule.

## Steps (browser, `mcp__obscura__*`)

"Your row" below means the balance or payout of "QA Guide <RUN>". Other rows may exist from other runs: do not act on them, and do not assert absolute row counts.

| # | Action | Expected |
|---|--------|----------|
| 1 | Log in as `finance`; sidebar "Pencairan Dana"; open `/payouts` | Heading "Pencairan Dana"; section "Saldo tersedia"; section "Daftar payout" with filters "Status" and "ID guide" |
| 2 | Read "Saldo tersedia" (after the cron ran) | Your row: Guide "QA Guide <RUN>", Mata uang IDR, Saldo `Rp 1.350.000` (1.500.000 minus 10 percent commission; via `<Money>`), Jumlah pendapatan `1`, button "Buat payout". One row per guide per currency; no total row and no sum across currencies |
| 3 | Click "Buat payout" on your row | Confirmation "Semua saldo tersedia Rp ... (1 pendapatan) akan dibundel menjadi satu payout untuk QA Guide <RUN>."; field "Catatan (opsional)"; buttons "Ya, buat payout" and "Batal"; no request yet. "Batal" closes it without a request |
| 4 | (KNOWN DEFECT, QA-C: when this was the LAST balance the backend answers `GET /admin/payouts/available` with `{"data":null}`; the page validates `z.array`, shows "Data dari server tidak sesuai format yang diharapkan." + "Coba lagi" and keeps the OLD balance row, instead of "Tidak ada saldo yang tersedia.") Reopen, enter note `qa`, double-click "Ya, buat payout" | Exactly one `POST /api/bff/admin/payouts` with `{"tourguide_id":<your guide id>,"currency":"IDR","note":"qa"}` -> 201; notice "Payout berhasil dibuat."; your balance row disappears; a new row (payout P1) with status "Menunggu transfer", same amount, Catatan `qa` appears in "Daftar payout" |
| 5 | Stale second tab (opened before step 4, still showing the balance), click "Buat payout" then "Ya, buat payout" | Alert "Tidak ada saldo yang tersedia untuk dibayarkan." (`NO_AVAILABLE_EARNINGS`) |
| 6 | P1: click "Tandai dibayar", then "Simpan pembayaran" with empty / spaces-only "Nomor referensi transfer" | Alert "Nomor referensi wajib diisi."; no `mark-paid` request. 101 characters: "Nomor referensi maksimal 100 karakter." Click "Batal" |
| 7 | P1: click "Batalkan" | Confirmation "Payout dibatalkan dan saldo guide kembali tersedia. Lanjutkan?" with "Ya, batalkan payout" / "Tidak"; "Tidak" sends nothing |
| 8 | Click "Batalkan" again, double-click "Ya, batalkan payout" | Exactly one `POST /api/bff/admin/payouts/<P1 id>/cancel` -> 200; notice "Payout dibatalkan. Saldo kembali tersedia."; P1 status "Dibatalkan"; your balance row is back in "Saldo tersedia" with the same amount and `1` earning |
| 9 | "Buat payout" -> "Ya, buat payout" again (payout P2) | New pending row P2 with the same amount; balance row gone again |
| 10 | P2: "Tandai dibayar", reference `QA-PAY-<RUN>`, double-click "Simpan pembayaran" | Exactly one `POST /api/bff/admin/payouts/<P2 id>/mark-paid` with `{"reference":"QA-PAY-<RUN>"}` -> 200; notice "Payout ditandai dibayar."; P2 status "Dibayar", Referensi `QA-PAY-<RUN>`, "Dibayar" date set, no action buttons on that row |
| 11 | Stale second tab still showing P2 as pending: "Tandai dibayar" with a reference, "Simpan pembayaran" | Alert "Payout tidak dalam status pending." (`PAYOUT_NOT_PENDING`) |
| 12 | Filters: choose Status "Dibayar"; open `/payouts?status=pending&tourguide_id=<your guide id>`; open `/payouts?status=bogus&tourguide_id=abc` | List requests carry `status=` / `tourguide_id=`; the URL values are the initial filter values; the last URL sends neither and shows "ID guide tidak valid (harus UUID); filter ini tidak dipakai." |
| 13 | Backend failure: `scripts/dev-backend.sh stop`, change the Status filter | Alert "Server tidak dapat dihubungi. Coba lagi nanti." with "Coba lagi"; at most 2 requests (one retry), then none; after restart "Coba lagi" sends exactly one new request |
| 14 | Log out, log in as `content` (no `payouts.write`), navigate `/payouts` and `/payouts/abc` | `/payouts` shows "Tidak punya akses"; no `/api/bff/admin/payouts` request. `/payouts/abc` has no route: a hard navigation is the 404 page for `content` AND `finance` (QA-C) |

## Needs extra data (not covered above)

Two currencies for one guide: needs a guide whose profile currency is USD and a USD platform bank account plus a USD payment (not verified here). "Two currencies render as separate rows, never summed" is covered by `payouts.test.tsx`.
