// @vitest-environment jsdom
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Permission } from "@/lib/permissions";

let granted: Permission[] = [];
vi.mock("@/lib/permissions", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/permissions")>()),
  useCan: (...perms: Permission[]) => perms.some((p) => granted.includes(p)),
}));

let searchParams = new URLSearchParams();
vi.mock("next/navigation", () => ({ useSearchParams: () => searchParams }));

import { GuidesPage } from "./guides-page";
import {
  GUIDE_A, GUIDE_A_ID, GUIDE_B, GUIDE_B_ID, GUIDE_C, guideDetail, SECRET_TEXTS,
} from "./test-fixtures";
import { bodyOf, callsTo, fail, fetchMock, holdWrites, makeTestClient, ok, renderWithClient, routeFetch } from "./test-utils";

const OPS: Permission[] = ["guides.read", "guides.verify"];
const FINANCE: Permission[] = ["guides.read", "guides.commission"];
const SUPPORT: Permission[] = ["guides.read"];

const LIST = "/api/bff/admin/tourguides";
const detailUrl = (id: string): string => `${LIST}/${id}`;

let rows: unknown[];
let listResponse: (() => Response) | null;
let patchResponse: (() => Response) | null;
let client = makeTestClient();

function mount(): void {
  routeFetch((key) => {
    if (key.startsWith(`GET ${LIST}?`)) {
      const res = listResponse?.();
      if (res) return res;
      return Response.json({ success: true, data: rows, meta: { page: 1, per_page: 20, total: rows.length } });
    }
    for (const id of [GUIDE_A_ID, GUIDE_B_ID]) {
      if (key === `GET ${detailUrl(id)}`) return ok(guideDetail(id));
      if (key === `PATCH ${detailUrl(id)}/verify` || key === `PATCH ${detailUrl(id)}/commission`) {
        return patchResponse?.() ?? ok(guideDetail(id, { verification_status: "verified", verified_at: "2026-12-09T03:00:00Z", verified_by: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" }));
      }
    }
    return undefined;
  });
  client = makeTestClient();
  client.setQueryData(["admin", "overview"], { queues: 1 });
  client.setQueryData(["admin", "payments"], { untouched: true });
  renderWithClient(<GuidesPage />, client);
}

async function openDetail(name: string): Promise<void> {
  await userEvent.click(await screen.findByRole("button", { name: `Detail ${name}` }));
}

beforeEach(() => {
  granted = OPS;
  searchParams = new URLSearchParams();
  rows = [GUIDE_A, GUIDE_B, GUIDE_C];
  listResponse = null;
  patchResponse = null;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("list and URL filters", () => {
  it("defaults to the pending queue and requests it once", async () => {
    mount();
    expect(await screen.findByText("Alex Tanaka")).toBeTruthy();
    expect(callsTo(`GET ${LIST}?`)).toEqual([`GET ${LIST}?verification_status=pending&page=1&per_page=20`]);
  });

  it("reads verification_status from the URL (overview link) and empty means all", async () => {
    searchParams = new URLSearchParams("verification_status=verified");
    mount();
    await screen.findByText("Alex Tanaka");
    expect(callsTo(`GET ${LIST}?`)[0]).toContain("verification_status=verified");
    cleanup();
    searchParams = new URLSearchParams("verification_status=");
    mount();
    await waitFor(() => expect(callsTo(`GET ${LIST}?`).some((c) => !c.includes("verification_status"))).toBe(true));
  });

  it("an unknown status in the URL falls back to the pending queue", async () => {
    searchParams = new URLSearchParams("verification_status=bogus");
    mount();
    await screen.findByText("Alex Tanaka");
    expect(callsTo(`GET ${LIST}?`)[0]).toContain("verification_status=pending");
  });

  it("shows the commission (own or default) and the masked account from the list row", async () => {
    mount();
    const table = await screen.findByRole("table", { name: "Daftar tour guide" });
    expect(within(table).getByText("12,5%")).toBeTruthy();
    expect(within(table).getAllByText("Default").length).toBe(2);
    expect(within(table).getByText("BCA ******7890 a.n. Alex Tanaka")).toBeTruthy();
  });
});

describe("sensitive KYC", () => {
  it("never requests GET /admin/tourguides/{id} on list or on opening the panel; secrets absent from the page", async () => {
    mount();
    await openDetail("Alex Tanaka");
    expect(await screen.findByRole("button", { name: "Tampilkan dokumen KYC dan rekening" })).toBeTruthy();
    expect(callsTo(`GET ${detailUrl(GUIDE_A_ID)}`)).toEqual([]);
    expect(callsTo(`GET ${detailUrl(GUIDE_B_ID)}`)).toEqual([]);
    for (const secret of SECRET_TEXTS) expect(document.body.textContent).not.toContain(secret);
  });

  it("requests the detail only on click, exactly once even on double click, then shows documents and bank account", async () => {
    mount();
    await openDetail("Alex Tanaka");
    await userEvent.dblClick(await screen.findByRole("button", { name: "Tampilkan dokumen KYC dan rekening" }));
    expect(await screen.findByText("1234567890")).toBeTruthy();
    expect(callsTo(`GET ${detailUrl(GUIDE_A_ID)}`).length).toBe(1);
    expect(screen.getByText("alex-secret@trevora.test")).toBeTruthy();
    const link = screen.getByRole("link", { name: /Buka dokumen/ });
    expect(link.getAttribute("href")).toContain("secretsig");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("revealing guide A then switching to guide B hides A's data at once", async () => {
    mount();
    await openDetail("Alex Tanaka");
    await userEvent.click(await screen.findByRole("button", { name: "Tampilkan dokumen KYC dan rekening" }));
    await screen.findByText("1234567890");
    await openDetail("Bima Prakoso");
    expect(screen.queryByText("1234567890")).toBeNull();
    expect(screen.queryByText("alex-secret@trevora.test")).toBeNull();
    expect(screen.getByRole("button", { name: "Tampilkan dokumen KYC dan rekening" })).toBeTruthy();
    // going back to A does not resurrect it either
    await openDetail("Alex Tanaka");
    expect(screen.queryByText("1234567890")).toBeNull();
  });

  it("a failed reveal shows the mapped error and nothing else", async () => {
    mount();
    await openDetail("Alex Tanaka");
    fetchMock.mockImplementationOnce(() => Promise.resolve(fail(403, "FORBIDDEN")));
    await userEvent.click(await screen.findByRole("button", { name: "Tampilkan dokumen KYC dan rekening" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(callsTo(`GET ${detailUrl(GUIDE_A_ID)}`).length).toBe(1);
  });
});

describe("verify", () => {
  it("confirm dialog first; verify sends exactly one PATCH even on double click; KYC in the response never reaches the page", async () => {
    mount();
    await openDetail("Alex Tanaka");
    await userEvent.click(await screen.findByRole("button", { name: "Verifikasi" }));
    expect(callsTo("PATCH")).toEqual([]);
    const dialog = screen.getByRole("alertdialog");
    const release = holdWrites();
    await userEvent.dblClick(within(dialog).getByRole("button", { name: "Ya, verifikasi" }));
    release();
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("diverifikasi"));
    expect(callsTo("PATCH")).toEqual([`PATCH ${detailUrl(GUIDE_A_ID)}/verify`]);
    expect(bodyOf(`PATCH ${detailUrl(GUIDE_A_ID)}/verify`)).toEqual({ verification_status: "verified", note: "" });
    for (const secret of SECRET_TEXTS) expect(document.body.textContent).not.toContain(secret);
  });

  it("a successful verify also invalidates the overview (queue count) and nothing unrelated", async () => {
    mount();
    await openDetail("Alex Tanaka");
    await userEvent.click(await screen.findByRole("button", { name: "Verifikasi" }));
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Ya, verifikasi" }));
    await screen.findByRole("status");
    expect(client.getQueryState(["admin", "overview"])?.isInvalidated).toBe(true);
    expect(client.getQueryState(["admin", "payments"])?.isInvalidated).toBe(false);
  });

  it("a failed verify invalidates nothing", async () => {
    patchResponse = () => fail(422, "VERIFICATION_NOT_SUBMITTED");
    mount();
    await openDetail("Alex Tanaka");
    await userEvent.click(await screen.findByRole("button", { name: "Verifikasi" }));
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Ya, verifikasi" }));
    await screen.findByRole("alert");
    expect(client.getQueryState(["admin", "overview"])?.isInvalidated).toBe(false);
  });

  it("rejecting without a note is refused before any request; whitespace counts as empty", async () => {
    mount();
    await openDetail("Alex Tanaka");
    await userEvent.click(await screen.findByRole("button", { name: "Tolak" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Catatan wajib diisi");
    await userEvent.type(screen.getByLabelText(/Catatan/), "   ");
    await userEvent.click(screen.getByRole("button", { name: "Tolak" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(callsTo("PATCH")).toEqual([]);
  });

  it("rejecting with a note confirms then sends the trimmed note", async () => {
    mount();
    await openDetail("Alex Tanaka");
    await userEvent.type(await screen.findByLabelText(/Catatan/), "  KTP buram  ");
    await userEvent.click(screen.getByRole("button", { name: "Tolak" }));
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Ya, tolak" }));
    await waitFor(() => expect(callsTo("PATCH").length).toBe(1));
    expect(bodyOf(`PATCH ${detailUrl(GUIDE_A_ID)}/verify`)).toEqual({ verification_status: "rejected", note: "KTP buram" });
  });

  it("cancel in the dialog sends nothing", async () => {
    mount();
    await openDetail("Alex Tanaka");
    await userEvent.click(await screen.findByRole("button", { name: "Verifikasi" }));
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Batal" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(callsTo("PATCH")).toEqual([]);
  });

  it("an unsubmitted guide cannot be verified or rejected (buttons disabled, reason shown)", async () => {
    searchParams = new URLSearchParams("verification_status=");
    mount();
    await openDetail("Citra Dewi");
    expect((await screen.findByRole("button", { name: "Verifikasi" })).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "Tolak" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByText(/belum mengajukan dokumen/)).toBeTruthy();
  });

  it("maps VERIFICATION_NOT_SUBMITTED from the backend (stale row)", async () => {
    patchResponse = () => fail(422, "VERIFICATION_NOT_SUBMITTED");
    mount();
    await openDetail("Alex Tanaka");
    await userEvent.click(await screen.findByRole("button", { name: "Verifikasi" }));
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Ya, verifikasi" }));
    expect((await screen.findByRole("alert")).textContent).toContain("belum mengajukan dokumen verifikasi");
    expect(callsTo("PATCH").length).toBe(1);
  });

  it("a 429 on verify is shown and never retried", async () => {
    patchResponse = () => fail(429, "RATE_LIMITED");
    mount();
    await openDetail("Alex Tanaka");
    await userEvent.click(await screen.findByRole("button", { name: "Verifikasi" }));
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Ya, verifikasi" }));
    await screen.findByRole("alert");
    expect(callsTo("PATCH").length).toBe(1);
  });

  it("nudges the admin to open the KYC first", async () => {
    mount();
    await openDetail("Alex Tanaka");
    expect(await screen.findByText(/Buka dokumen KYC/)).toBeTruthy();
  });
});

describe("commission", () => {
  async function save(text: string): Promise<void> {
    const input = await screen.findByLabelText(/Komisi \(%\)/);
    await userEvent.clear(input);
    if (text !== "") await userEvent.type(input, text);
    await userEvent.click(screen.getByRole("button", { name: "Simpan komisi" }));
  }
  const commissionKey = `PATCH ${detailUrl(GUIDE_A_ID)}/commission`;

  beforeEach(() => {
    granted = FINANCE;
  });

  it("0 is a real 0% and is sent as the number 0", async () => {
    mount();
    await openDetail("Alex Tanaka");
    await save("0");
    await waitFor(() => expect(callsTo("PATCH").length).toBe(1));
    expect(bodyOf(commissionKey)).toEqual({ commission_rate: 0 });
  });

  it("an empty field is sent as null (reset to default)", async () => {
    mount();
    await openDetail("Bima Prakoso");
    await save("");
    await waitFor(() => expect(callsTo("PATCH").length).toBe(1));
    expect(bodyOf(`PATCH ${detailUrl(GUIDE_B_ID)}/commission`)).toEqual({ commission_rate: null });
  });

  it("accepts decimals with a comma and sends a number", async () => {
    mount();
    await openDetail("Alex Tanaka");
    await save("12,5");
    await waitFor(() => expect(callsTo("PATCH").length).toBe(1));
    expect(bodyOf(commissionKey)).toEqual({ commission_rate: 12.5 });
  });

  it.each(["101", "-1", "abc", "1.234", "100.01"])("rejects %s before any request", async (text) => {
    mount();
    await openDetail("Alex Tanaka");
    await save(text);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(callsTo("PATCH")).toEqual([]);
  });

  it("100 is accepted (upper bound)", async () => {
    mount();
    await openDetail("Alex Tanaka");
    await save("100");
    await waitFor(() => expect(callsTo("PATCH").length).toBe(1));
    expect(bodyOf(commissionKey)).toEqual({ commission_rate: 100 });
  });

  it("double click sends exactly one request", async () => {
    mount();
    await openDetail("Alex Tanaka");
    const input = await screen.findByLabelText(/Komisi \(%\)/);
    await userEvent.type(input, "10");
    const release = holdWrites();
    await userEvent.dblClick(screen.getByRole("button", { name: "Simpan komisi" }));
    release();
    await waitFor(() => expect(screen.getByRole("status")).toBeTruthy());
    expect(callsTo("PATCH").length).toBe(1);
  });

  it("explains when it applies and shows the current effective value and whether it is the default", async () => {
    mount();
    await openDetail("Alex Tanaka");
    expect(await screen.findByText("Berlaku untuk bukti transfer yang dikirim setelahnya.")).toBeTruthy();
    expect(screen.getByText(/Komisi saat ini: default platform/)).toBeTruthy();
    cleanup();
    mount();
    await openDetail("Bima Prakoso");
    expect(await screen.findByText(/Komisi saat ini: 12,5%/)).toBeTruthy();
  });
});

describe("permissions", () => {
  it("support (guides.read only) sees the summary and KYC reveal but no verify or commission controls", async () => {
    granted = SUPPORT;
    mount();
    await openDetail("Alex Tanaka");
    expect(await screen.findByRole("button", { name: "Tampilkan dokumen KYC dan rekening" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Verifikasi" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Tolak" })).toBeNull();
    expect(screen.queryByLabelText(/Komisi \(%\)/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Simpan komisi" })).toBeNull();
  });

  it("ops sees verify but not commission; finance the reverse", async () => {
    mount();
    await openDetail("Alex Tanaka");
    expect(await screen.findByRole("button", { name: "Verifikasi" })).toBeTruthy();
    expect(screen.queryByLabelText(/Komisi \(%\)/)).toBeNull();
    cleanup();
    granted = FINANCE;
    mount();
    await openDetail("Alex Tanaka");
    expect(await screen.findByLabelText(/Komisi \(%\)/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Verifikasi" })).toBeNull();
  });
});

describe("backend failures (Review Focus 3)", () => {
  it.each([[503, "BACKEND_UNAVAILABLE", "Server tidak dapat dihubungi"], [429, "RATE_LIMITED", "Terlalu banyak"]])(
    "%i on the list shows an alert, one request, no retry loop; Coba lagi sends exactly one more",
    async (status, code, text) => {
      listResponse = () => fail(status, code);
      mount();
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toContain(text);
      await new Promise((r) => setTimeout(r, 50));
      expect(callsTo(`GET ${LIST}?`).length).toBe(1);
      listResponse = null;
      await userEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
      await screen.findByText("Alex Tanaka");
      expect(callsTo(`GET ${LIST}?`).length).toBe(2);
    },
  );
});
