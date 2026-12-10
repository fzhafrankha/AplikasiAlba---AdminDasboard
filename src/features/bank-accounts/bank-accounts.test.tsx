// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BANK_ACCOUNT, envelope, failure } from "../payments/test-fixtures";
import { BankAccountsPage } from "./bank-accounts-page";
import { bankAccountSchema, normalizeAccountNumber, validateBankAccountForm } from "./schemas";

const LIST_URL = "/api/bff/admin/bank-accounts";
const IDR = BANK_ACCOUNT;
const USD = { ...BANK_ACCOUNT, id: "usd-1", bank_name: "Wise", account_number: "9876543210", currency: "USD", swift_code: "TRWIUS35", is_active: false, display_order: 1 };

const fetchMock = vi.fn<typeof fetch>();
let accounts: unknown[];
let settingsResponse: () => Response;
let writeResponse: () => Response;

function writes(): Array<{ method: string; url: string; body: string | undefined }> {
  return fetchMock.mock.calls
    .filter(([, init]) => init?.method !== undefined)
    .map(([url, init]) => ({ method: String(init?.method), url: String(url), body: init?.body as string | undefined }));
}

function mount(): ReturnType<typeof render> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <BankAccountsPage />
    </QueryClientProvider>,
  );
}

function rowOf(text: string): HTMLElement {
  return screen.getByText(text).closest("tr") as HTMLElement;
}

beforeEach(() => {
  accounts = [IDR, USD];
  settingsResponse = () => envelope({ supported_currencies: ["IDR", "USD"], commission_rate_default: "10" });
  writeResponse = () => envelope(IDR);
  fetchMock.mockReset();
  fetchMock.mockImplementation((url, init) => {
    const path = String(url);
    if (init?.method !== undefined) return new Promise((resolve) => setTimeout(() => resolve(writeResponse()), 30));
    if (path === LIST_URL) return Promise.resolve(envelope(accounts));
    if (path === "/api/bff/admin/settings") return Promise.resolve(settingsResponse());
    return Promise.resolve(failure(404, "ROUTE_NOT_FOUND"));
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("schemas and form validation", () => {
  it("accepts the real backend shape", () => {
    expect(bankAccountSchema.safeParse(IDR).success).toBe(true);
    expect(bankAccountSchema.safeParse(USD).success).toBe(true);
  });
  it("strips spaces from account numbers like the backend does", () => {
    expect(normalizeAccountNumber(" 1234 5678\t90 ")).toBe("1234567890");
  });
  it("validates required fields, lengths and the currency format", () => {
    const base = { bank_name: "BCA", account_number: "1234", account_holder: "PT", currency: "IDR", swift_code: "", notes: "", display_order: "0", is_active: true };
    expect(validateBankAccountForm(base).ok).toBe(true);
    const bad = validateBankAccountForm({ ...base, bank_name: "B", account_number: "1 2 3", account_holder: "", currency: "idr", display_order: "-1" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(Object.keys(bad.errors).sort()).toEqual(["account_holder", "account_number", "bank_name", "currency", "display_order"]);
  });
});

describe("<BankAccountsPage> list", () => {
  it("lists every account in server order across currencies, with inactive ones marked", async () => {
    mount();
    await screen.findByText("BCA");
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain("IDR");
    expect(rows[1]?.textContent).toContain("USD");
    expect(within(rowOf("BCA")).getByText("Aktif")).toBeTruthy();
    expect(within(rowOf("Wise")).getByText("Nonaktif")).toBeTruthy();
  });

  it("shows an ErrorState on 503 with no automatic retry loop (Review Focus 3)", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(failure(503, "BACKEND_UNAVAILABLE")));
    const user = userEvent.setup();
    mount();
    await screen.findByRole("alert");
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(fetchMock.mock.calls.filter(([url]) => String(url) === LIST_URL)).toHaveLength(1);
    fetchMock.mockImplementation((url) => Promise.resolve(String(url) === LIST_URL ? envelope(accounts) : envelope({})));
    await user.click(screen.getByRole("button", { name: "Coba lagi" }));
    await screen.findByText("BCA");
  });

  it("shows the rate-limit message on 429", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(failure(429, "RATE_LIMITED")));
    mount();
    expect((await screen.findByRole("alert")).textContent).toContain("Terlalu banyak permintaan");
  });

  it("shows an empty message", async () => {
    accounts = [];
    mount();
    expect(await screen.findByText("Belum ada rekening.")).toBeTruthy();
  });
});

describe("create", () => {
  async function fill(user: ReturnType<typeof userEvent.setup>, over: Partial<Record<string, string>> = {}): Promise<void> {
    const v = { bank: "Mandiri", number: "1234 5678 90", holder: "PT Trevora", currency: "idr", ...over };
    await user.click(await screen.findByRole("button", { name: "Tambah rekening" }));
    if (v.bank) await user.type(screen.getByLabelText("Nama bank"), v.bank);
    if (v.number) await user.type(screen.getByLabelText("Nomor rekening"), v.number);
    if (v.holder) await user.type(screen.getByLabelText("Nama pemilik rekening"), v.holder);
    if (v.currency) await user.type(screen.getByLabelText("Mata uang"), v.currency);
  }

  it("validates before sending anything", async () => {
    const user = userEvent.setup();
    mount();
    await fill(user, { bank: "", number: "12", holder: "", currency: "ID" });
    await user.click(screen.getByRole("button", { name: "Simpan" }));
    expect(await screen.findByText("Nama bank minimal 2 karakter.")).toBeTruthy();
    expect(screen.getByText("Nomor rekening minimal 4 karakter.")).toBeTruthy();
    expect(screen.getByText("Nama pemilik rekening minimal 2 karakter.")).toBeTruthy();
    expect(screen.getByText("Mata uang harus 3 huruf kapital (contoh: IDR).")).toBeTruthy();
    expect(writes()).toHaveLength(0);
  });

  it("uppercases the currency, strips spaces from the number and sends one POST on a double click", async () => {
    const user = userEvent.setup();
    mount();
    await fill(user);
    expect((screen.getByLabelText("Mata uang") as HTMLInputElement).value).toBe("IDR");
    await user.dblClick(screen.getByRole("button", { name: "Simpan" }));
    await screen.findByText("Rekening ditambahkan.");
    expect(writes()).toHaveLength(1);
    expect(writes()[0]?.method).toBe("POST");
    expect(writes()[0]?.url).toBe(LIST_URL);
    expect(JSON.parse(writes()[0]?.body ?? "{}")).toEqual({
      bank_name: "Mandiri",
      account_number: "1234567890",
      account_holder: "PT Trevora",
      currency: "IDR",
      display_order: 0,
      is_active: true,
    });
  });

  it("suggests supported currencies from the settings endpoint but still works when settings fail", async () => {
    const user = userEvent.setup();
    const first = mount();
    await user.click(await screen.findByRole("button", { name: "Tambah rekening" }));
    await waitFor(() => expect(document.querySelectorAll("datalist option")).toHaveLength(2));
    first.unmount();
    settingsResponse = () => failure(500, "INTERNAL_ERROR");
    mount();
    await user.click(await screen.findByRole("button", { name: "Tambah rekening" }));
    expect(screen.getByLabelText("Mata uang")).toBeTruthy();
    expect(document.querySelectorAll("datalist option")).toHaveLength(0);
  });

  it("shows the backend reason, e.g. an unsupported currency", async () => {
    writeResponse = () => failure(422, "CURRENCY_NOT_SUPPORTED");
    const user = userEvent.setup();
    mount();
    await fill(user, { currency: "xyz" });
    await user.click(screen.getByRole("button", { name: "Simpan" }));
    expect((await screen.findByText("Mata uang tidak didukung.")).getAttribute("role")).toBe("alert");
  });
});

describe("edit", () => {
  it("sends only the changed fields in a PATCH", async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByText("BCA");
    await user.click(within(rowOf("BCA")).getByRole("button", { name: "Ubah" }));
    const holder = screen.getByLabelText("Nama pemilik rekening");
    await user.clear(holder);
    await user.type(holder, "PT Trevora Baru");
    expect((screen.getByLabelText("Mata uang") as HTMLInputElement).disabled).toBe(true);
    await user.click(screen.getByRole("button", { name: "Simpan" }));
    await screen.findByText("Rekening diperbarui.");
    expect(writes()).toHaveLength(1);
    expect(writes()[0]?.method).toBe("PATCH");
    expect(writes()[0]?.url).toBe(`${LIST_URL}/${IDR.id}`);
    expect(JSON.parse(writes()[0]?.body ?? "{}")).toEqual({ account_holder: "PT Trevora Baru" });
  });

  it("does not send a request when nothing changed", async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByText("BCA");
    await user.click(within(rowOf("BCA")).getByRole("button", { name: "Ubah" }));
    await user.click(screen.getByRole("button", { name: "Simpan" }));
    expect(await screen.findByText("Tidak ada perubahan.")).toBeTruthy();
    expect(writes()).toHaveLength(0);
  });

  it("activates an inactive account with a one-field PATCH", async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByText("Wise");
    await user.click(within(rowOf("Wise")).getByRole("button", { name: "Aktifkan" }));
    await screen.findByText("Rekening diaktifkan.");
    expect(JSON.parse(writes()[0]?.body ?? "{}")).toEqual({ is_active: true });
  });
});

describe("deactivate (I-5)", () => {
  it("asks first, naming bank and currency, and cancelling sends nothing", async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByText("BCA");
    await user.click(within(rowOf("BCA")).getByRole("button", { name: "Nonaktifkan" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("BCA");
    expect(dialog.textContent).toContain("IDR");
    expect(dialog.textContent).toContain("Traveller tidak bisa lagi memilih rekening ini");
    expect(writes()).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Batal" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(writes()).toHaveLength(0);
  });

  it("confirming sends exactly one PATCH {is_active:false}, even on a double click", async () => {
    writeResponse = () => {
      accounts = [{ ...IDR, is_active: false }, USD];
      return envelope({ ...IDR, is_active: false });
    };
    const user = userEvent.setup();
    mount();
    await screen.findByText("BCA");
    await user.click(within(rowOf("BCA")).getByRole("button", { name: "Nonaktifkan" }));
    await user.dblClick(screen.getByRole("button", { name: "Ya, nonaktifkan rekening" }));
    expect(await screen.findByText("Rekening dinonaktifkan.")).toBeTruthy();
    expect(writes()).toHaveLength(1);
    expect(writes()[0]?.method).toBe("PATCH");
    expect(JSON.parse(writes()[0]?.body ?? "{}")).toEqual({ is_active: false });
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("activation stays a single click without any confirmation", async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByText("Wise");
    await user.click(within(rowOf("Wise")).getByRole("button", { name: "Aktifkan" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await screen.findByText("Rekening diaktifkan.");
    expect(writes()).toHaveLength(1);
  });
});

describe("delete", () => {
  it("asks for confirmation first", async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByText("BCA");
    await user.click(within(rowOf("BCA")).getByRole("button", { name: "Hapus" }));
    expect(writes()).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Batal" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(writes()).toHaveLength(0);
  });

  it("reports removal when the account is gone after the refetch", async () => {
    writeResponse = () => {
      accounts = [USD];
      return envelope({ deleted: true });
    };
    const user = userEvent.setup();
    mount();
    await screen.findByText("BCA");
    await user.click(within(rowOf("BCA")).getByRole("button", { name: "Hapus" }));
    await user.dblClick(screen.getByRole("button", { name: "Ya, hapus rekening" }));
    expect(await screen.findByText("Rekening dihapus.")).toBeTruthy();
    expect(screen.queryByText("BCA")).toBeNull();
    expect(writes()).toHaveLength(1);
    expect(writes()[0]?.method).toBe("DELETE");
  });

  it("says dinonaktifkan when the used account is still listed as inactive", async () => {
    writeResponse = () => {
      accounts = [{ ...IDR, is_active: false }, USD];
      return envelope({ deleted: true });
    };
    const user = userEvent.setup();
    mount();
    await screen.findByText("BCA");
    await user.click(within(rowOf("BCA")).getByRole("button", { name: "Hapus" }));
    await user.click(screen.getByRole("button", { name: "Ya, hapus rekening" }));
    const message = await screen.findByRole("status");
    expect(message.textContent).toContain("dinonaktifkan");
    expect(message.textContent).toContain("tidak dihapus");
    expect(within(rowOf("BCA")).getByText("Nonaktif")).toBeTruthy();
  });

  it("is honest when the refetch after deleting fails", async () => {
    writeResponse = () => envelope({ deleted: true });
    const user = userEvent.setup();
    mount();
    await screen.findByText("BCA");
    await user.click(within(rowOf("BCA")).getByRole("button", { name: "Hapus" }));
    fetchMock.mockImplementation((url, init) =>
      init?.method !== undefined
        ? Promise.resolve(envelope({ deleted: true }))
        : Promise.resolve(String(url) === LIST_URL ? failure(503, "BACKEND_UNAVAILABLE") : envelope({})),
    );
    await user.click(screen.getByRole("button", { name: "Ya, hapus rekening" }));
    expect((await screen.findByText(/Muat ulang daftar/)).textContent).not.toContain("dihapus.");
    expect(screen.getByText("BCA")).toBeTruthy(); // stale data stays visible
  });
});
