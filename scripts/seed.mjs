// Seeds the local backend (scripts/dev-backend.sh start) with admins + a submitted payment.
// Idempotent: re-running reuses what exists. Output: .seed/state.json (local-only dev fixture).
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { totp } from "./totp.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SEED_DIR = join(ROOT, ".seed");
const STATE_FILE = join(SEED_DIR, "state.json");
const BACKEND_DIR = process.env.TREVORA_BACKEND_DIR ?? join(ROOT, "..", "AplikasiAlba-Backend");
const API = process.env.TREVORA_API_BASE_URL ?? "http://localhost:8080/api/v1";
const DB_URL = "mysql://trevora:trevora@127.0.0.1:3306/trevora";

// Stable local-only fixtures (never used outside this dev machine).
const ADMIN_ROLES = ["super_admin", "finance", "support", "content", "ops"];
const adminCreds = (role) => ({
  email: `${role.replace("_", "-")}@trevora.test`,
  password: `Trevora-${role}-Test-2026!`,
});
const TRAVELLER = { email: "traveller@trevora.test", password: "Trevora-Traveller-2026!", name: "Siti Aminah" };
const GUIDE = { email: "guide@trevora.test", password: "Trevora-Guide-2026!!", name: "Alex Tanaka" };
const BANK = { bank_name: "BCA", account_number: "1234567890", account_holder: "PT Trevora Test", currency: "IDR" };
const DEST_NAME = "Tokyo (seed)";
const SCHEDULE_TITLE = "Tokyo City Tour (seed)";
const SCHEDULE_PRICE = 1500000;
// 1x1 PNG
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

mkdirSync(SEED_DIR, { recursive: true });
const state = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, "utf8")) : {};
state.admins ??= {};
const save = () => writeFileSync(STATE_FILE, JSON.stringify(state, null, 2) + "\n");
const log = (...a) => console.log("[seed]", ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class ApiError extends Error {
  constructor(method, path, status, body) {
    super(`${method} ${path} -> ${status} ${JSON.stringify(body)}`);
    this.status = status;
    this.code = body?.error?.code;
  }
}

async function call(method, path, { body, token, headers = {}, expect } = {}) {
  for (let attempt = 0; ; attempt++) {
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
    let json;
    try { json = text ? JSON.parse(text) : null; } catch { json = text; }
    // per-IP auth rate limit only; the per-admin MFA limit (5 / 5 min) will not clear in 60 s
    if (res.status === 429 && json?.error?.code !== "TOO_MANY_MFA_ATTEMPTS" && attempt < 6) { await sleep(10_000); continue; }
    const ok = expect ? [].concat(expect).includes(res.status) : res.ok;
    if (!ok) throw new ApiError(method, path, res.status, json);
    return json?.data !== undefined ? json.data : json;
  }
}

// ---- TOTP login. The backend rejects a code it has already seen, so on INVALID_TOTP we wait for the next 30 s window.
async function mfaVerify(mfaToken, secret, admin) {
  // Every verify call (even a failed one) counts toward 5 per 5 min, so avoid wasted attempts:
  // if the current code is the one this admin used in the last 90 s, wait for the next window first.
  for (let attempt = 0; ; attempt++) {
    const code = totp(secret);
    if (admin.lastCode === code && Date.now() - admin.lastCodeAt < 90_000) {
      const wait = 30_000 - (Date.now() % 30_000) + 500;
      log(`TOTP code already used, waiting ${Math.ceil(wait / 1000)}s for next window`);
      await sleep(wait);
      continue;
    }
    try {
      const r = await call("POST", "/auth/mfa/verify", { body: { mfa_token: mfaToken, code } });
      admin.lastCode = code;
      admin.lastCodeAt = Date.now();
      save();
      return r;
    } catch (e) {
      if (e.code !== "INVALID_TOTP" || attempt >= 2) throw e;
      await sleep(30_000 - (Date.now() % 30_000) + 500); // unexpected replay (state lost): next window
    }
  }
}

async function adminLogin(role) {
  const { email, password } = state.admins[role];
  const r = await call("POST", "/auth/login", { body: { identifier: email, password } });
  if (!r.mfa_required) throw new Error(`${role}: expected MFA challenge`);
  let verified;
  if (r.mfa_setup_required) {
    const setup = await call("POST", "/auth/mfa/setup", { body: { mfa_token: r.mfa_token } });
    state.admins[role].totpSecret = setup.secret;
    save(); // persist before verify so a crash cannot lose the secret
    verified = await mfaVerify(r.mfa_token, setup.secret, state.admins[role]);
  } else {
    if (!state.admins[role].totpSecret) {
      throw new Error(`${role}: TOTP already enrolled but secret missing from ${STATE_FILE}; reset the trevora database`);
    }
    verified = await mfaVerify(r.mfa_token, state.admins[role].totpSecret, state.admins[role]);
  }
  state.admins[role].enrolled = true;
  save();
  return verified.tokens.access_token;
}

async function login(c) {
  const r = await call("POST", "/auth/login", { body: { identifier: c.email, password: c.password } });
  return r.tokens.access_token;
}

// ---- 0. health
{
  const res = await fetch(API.replace(/\/api\/v1$/, "") + "/readyz").catch(() => null);
  if (!res?.ok) throw new Error("backend not ready at /readyz; run scripts/dev-backend.sh start");
}

// ---- 1. admins
for (const role of ADMIN_ROLES) {
  state.admins[role] = { ...adminCreds(role), totpSecret: "", ...state.admins[role] };
}
save();

async function superLogin() {
  try {
    return await adminLogin("super_admin");
  } catch (e) {
    if (e.code !== "INVALID_CREDENTIALS") throw e;
    log("creating first super_admin via migrate create-admin");
    const { email, password } = state.admins.super_admin;
    const prebuilt = join(SEED_DIR, "migrate"); // built by dev-backend.sh start
    const [cmd, args] = existsSync(prebuilt) ? [prebuilt, []] : ["go", ["run", "./cmd/migrate"]];
    execFileSync(cmd, [...args, "create-admin", email, "Super Admin"], {
      cwd: BACKEND_DIR,
      env: { ...process.env, APP_ENV: "development", DATABASE_URL: DB_URL, ADMIN_PASSWORD: password },
      stdio: "inherit",
    });
    return adminLogin("super_admin");
  }
}
const SUPER = await superLogin();
log("super_admin logged in");

for (const role of ADMIN_ROLES.filter((r) => r !== "super_admin")) {
  const { email, password } = state.admins[role];
  try {
    await call("POST", "/admin/users", {
      token: SUPER,
      body: { role: "admin", admin_roles: [role], name: `${role} admin`, email, password },
      expect: 201,
    });
    log("created admin", role);
  } catch (e) {
    if (e.code !== "EMAIL_ALREADY_REGISTERED") throw e;
  }
  if (!state.admins[role].enrolled) {
    await adminLogin(role);
    log("enrolled TOTP for", role);
  }
}

// ---- 2. traveller + guide (admin-created: email already verified)
async function ensureUser(c, role) {
  try {
    const u = await call("POST", "/admin/users", { token: SUPER, body: { role, name: c.name, email: c.email, password: c.password }, expect: 201 });
    log("created", role, c.email);
    return u.id;
  } catch (e) {
    if (e.code !== "EMAIL_ALREADY_REGISTERED") throw e;
  }
}
await ensureUser(TRAVELLER, "traveller");
await ensureUser(GUIDE, "tour_guide");
const TRAV = await login(TRAVELLER);
const GUIDE_TOKEN = await login(GUIDE);
const travMe = await call("GET", "/me", { token: TRAV });
const guideMe = await call("GET", "/me", { token: GUIDE_TOKEN });
state.traveller = { email: TRAVELLER.email, password: TRAVELLER.password, id: travMe.id };
state.guide = { email: GUIDE.email, password: GUIDE.password, id: guideMe.id, profileId: guideMe.profile.id };
save();

// ---- 3. platform bank account (IDR)
const banks = await call("GET", "/admin/bank-accounts", { token: SUPER });
let bank = (banks ?? []).find((b) => b.account_number.replace(/\s/g, "") === BANK.account_number && b.account_holder === BANK.account_holder);
bank ??= await call("POST", "/admin/bank-accounts", { token: SUPER, body: BANK, expect: 201 });
state.bankAccountId = bank.id;
save();

// ---- 4. catalog: destination, then verified guide + published schedule
const countries = await call("GET", "/countries?search=japan", { token: SUPER });
const JP = countries[0].id;
const found = await call("GET", `/destinations/search?q=${encodeURIComponent(DEST_NAME)}&country_id=${JP}`, { token: SUPER });
let dest = (found ?? []).find((d) => d.name === DEST_NAME);
dest ??= await call("POST", "/admin/destinations", {
  token: SUPER,
  body: { country_id: JP, name: DEST_NAME, latitude: 35.68, longitude: 139.76, tags: ["culture", "food"], popularity_score: 90 },
  expect: 201,
});

async function presignUpload(token, purpose) {
  const ps = await call("POST", "/uploads/presign", { token, body: { purpose, content_type: "image/png", size_bytes: PNG.length }, expect: 201 });
  const put = await fetch(ps.upload_url, { method: "PUT", headers: { "Content-Type": "image/png" }, body: PNG });
  if (!put.ok) throw new Error(`S3 PUT failed: ${put.status} ${await put.text()}`);
  return ps.file_key;
}

if (guideMe.profile.verification_status !== "verified") {
  await call("PATCH", "/me/tourguide-profile", {
    token: GUIDE_TOKEN,
    body: { bio: "Tokyo local guide (seed)", experience_years: 5, languages: ["en", "ja", "id"], currency: "IDR" },
  });
  if (guideMe.profile.verification_status === "unsubmitted") {
    await call("POST", "/me/tourguide-profile/verification", {
      token: GUIDE_TOKEN,
      body: {
        documents: [{ type: "id_card", file_key: await presignUpload(GUIDE_TOKEN, "guide_kyc") }],
        bank_account: { bank_name: "BCA", account_number: "1234567890", account_holder: GUIDE.name },
      },
    });
  }
  await call("PATCH", `/admin/tourguides/${state.guide.profileId}/verify`, { token: SUPER, body: { verification_status: "verified" } });
  log("guide verified");
}

const mySchedules = await call("GET", "/me/tour-schedules", { token: GUIDE_TOKEN });
let schedule = (mySchedules ?? []).find((s) => s.title === SCHEDULE_TITLE && s.status !== "cancelled");
if (!schedule) {
  const day = new Date(Date.now() + 20 * 86400_000).toISOString().slice(0, 10);
  schedule = await call("POST", "/tour-schedules", {
    token: GUIDE_TOKEN,
    expect: 201,
    body: {
      destination_id: dest.id, title: SCHEDULE_TITLE, date: day, start_time: "09:00", end_time: "17:00", capacity: 3,
      price: SCHEDULE_PRICE, meeting_point: "Shibuya Station", meeting_point_lat: 35.658, meeting_point_lng: 139.7016,
    },
  });
}
if (schedule.status !== "published") {
  await call("POST", `/tour-schedules/${schedule.id}/publish`, { token: GUIDE_TOKEN });
  log("schedule published");
}
state.catalog = { destinationId: dest.id, scheduleId: schedule.id };
save();

// ---- 5. booking + payment proof (one submitted payment)
async function existingBooking() {
  const id = state.payments?.bookingId;
  if (id) {
    try { return await call("GET", `/bookings/${id}`, { token: TRAV }); } catch (e) { if (e.status !== 404) throw e; }
  }
  const list = await call("GET", "/bookings", { token: TRAV });
  return (list ?? []).find((b) => b.tour_schedule_id === schedule.id && !["cancelled", "refunded"].includes(b.status));
}

let booking = await existingBooking();
if (!booking) {
  const r = await call("POST", "/bookings", { token: TRAV, body: { tour_schedule_id: schedule.id, participant_count: 1 }, expect: 201 });
  booking = r.booking;
  log("booking created", booking.id);
}

// The submitted queue is the truth, so the fixture can be restored after a browser test rejected the payment.
const submitted = await call("GET", "/admin/payments?status=submitted", { token: SUPER });
let payment = (submitted ?? []).find((p) => p.booking_id === booking.id);
if (!payment) {
  if (booking.status !== "pending") {
    throw new Error(`booking ${booking.id} is ${booking.status} with no submitted payment; reset the trevora database to re-seed`);
  }
  payment = await call("POST", `/bookings/${booking.id}/payment-proofs`, {
    token: TRAV,
    headers: { "Idempotency-Key": `seed-${booking.id}-${Date.now()}` },
    expect: [200, 201],
    body: {
      bank_account_id: bank.id,
      file_key: await presignUpload(TRAV, "payment_proof"),
      sender_name: TRAVELLER.name,
      sender_bank: "Mandiri",
      transferred_amount: SCHEDULE_PRICE,
      transfer_date: new Date().toISOString().slice(0, 10),
    },
  });
  log("payment proof submitted", payment.id);
}
state.payments = { submittedId: payment.id, bookingId: booking.id };
save();

// ---- 6. self-check: finance sees the payment queue
const FIN = await adminLogin("finance");
const queue = await call("GET", "/admin/payments?status=submitted", { token: FIN });
if (queue.length !== 1 || queue[0].id !== state.payments.submittedId) {
  throw new Error(`expected exactly the seeded submitted payment, finance sees ${queue.length}: ${JSON.stringify(queue.map((p) => p.id))}`);
}
log("finance sees exactly 1 submitted payment:", queue[0].id);
log("state written to", STATE_FILE);
