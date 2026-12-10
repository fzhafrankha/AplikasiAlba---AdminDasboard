// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => "/documents",
  useSearchParams: () => new URLSearchParams(""),
  notFound: () => {
    throw new Error("not found");
  },
}));
vi.mock("@/lib/api", async (importActual) => ({ ...(await importActual<typeof import("@/lib/api")>()), logout: vi.fn() }));
vi.mock("@/lib/refresh", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/refresh")>()),
  startSessionRefresh: () => () => undefined,
}));

import DashboardLayout from "@/app/(dashboard)/layout";

import { DocumentsPage } from "./documents-page";
import { DOC_A } from "./test-fixtures";

// Permission sets copied from the backend role matrix (internal/platform/authn/permissions.go).
const FINANCE = ["payments.read", "payments.write", "refunds.write", "bookings.read", "users.read"];
const SUPPORT = ["support.chat", "users.read", "bookings.read", "payments.read", "documents.read", "documents.review"];
const READ_ONLY = ["documents.read"];

const fetchMock = vi.fn<typeof fetch>();

function sessionFor(permissions: string[]): Response {
  return Response.json({
    success: true,
    data: { user: { id: "u1", name: "Tes", email: "t@trevora.test", role: "admin", admin_roles: [], permissions } },
  });
}
function serve(permissions: string[]): void {
  fetchMock.mockImplementation((url) =>
    Promise.resolve(
      String(url).startsWith("/api/bff/admin/documents")
        ? Response.json({ success: true, data: [DOC_A], meta: { page: 1, per_page: 20, total: 1 } })
        : sessionFor(permissions),
    ),
  );
}
function mount(): void {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <DashboardLayout>
        <DocumentsPage />
      </DashboardLayout>
    </QueryClientProvider>,
  );
}
const documentRequests = (): string[] =>
  fetchMock.mock.calls.map(([url]) => String(url)).filter((url) => url.includes("admin/documents"));

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("documents area gate and review permission", () => {
  it("finance (no documents.read) is forbidden at /documents and never calls the documents API", async () => {
    serve(FINANCE);
    mount();
    expect(await screen.findByText("Tidak punya akses")).toBeTruthy();
    expect(documentRequests()).toHaveLength(0);
  });

  it("support (documents.review) sees the review form", async () => {
    serve(SUPPORT);
    mount();
    await userEvent.setup().click(await screen.findByRole("button", { name: `Detail dokumen ${String(DOC_A.id)}` }));
    expect(screen.getByRole("form", { name: "Tinjau dokumen" })).toBeTruthy();
    expect(documentRequests().filter((u) => /documents\/[^/?]+$/.test(u))).toHaveLength(0);
  });

  it("documents.read alone sees the document but no review form", async () => {
    serve(READ_ONLY);
    mount();
    await userEvent.setup().click(await screen.findByRole("button", { name: `Detail dokumen ${String(DOC_A.id)}` }));
    expect(screen.getByRole("button", { name: "Tampilkan dokumen" })).toBeTruthy();
    expect(screen.queryByRole("form", { name: "Tinjau dokumen" })).toBeNull();
  });
});
