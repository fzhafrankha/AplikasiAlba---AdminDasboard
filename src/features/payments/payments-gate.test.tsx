// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let pathname = "/payments";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => pathname,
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

import { PaymentDetailPage } from "./payment-detail";
import { PaymentsPage } from "./payments-page";
import { envelope, SUBMITTED } from "./test-fixtures";

const CONTENT = ["catalog.write", "visa.read", "visa.write", "schedules.read"];
const SUPPORT = ["support.chat", "users.read", "bookings.read", "payments.read"];
const FINANCE = ["payments.read", "payments.write", "refunds.write", "payouts.write", "revenue.read", "bank_accounts.write"];

const fetchMock = vi.fn<typeof fetch>();

function sessionFor(permissions: string[]): Response {
  return Response.json({
    success: true,
    data: { user: { id: "u1", name: "Tes", email: "t@trevora.test", role: "admin", admin_roles: [], permissions } },
  });
}

function mount(children: React.ReactNode): ReturnType<typeof render> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <DashboardLayout>{children}</DashboardLayout>
    </QueryClientProvider>,
  );
}

function paymentRequests(): string[] {
  return fetchMock.mock.calls.map(([url]) => String(url)).filter((url) => url.includes("admin/payments"));
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("payments area gate", () => {
  it("blocks the content role on /payments and /payments/<id>, and never calls the payments API", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(sessionFor(CONTENT)));
    for (const [path, page] of [
      ["/payments", <PaymentsPage key="l" />],
      [`/payments/${SUBMITTED.id}`, <PaymentDetailPage key="d" id={SUBMITTED.id} />],
    ] as const) {
      pathname = path;
      const view = mount(page);
      expect(await screen.findByText("Tidak punya akses")).toBeTruthy();
      view.unmount();
    }
    expect(paymentRequests()).toHaveLength(0);
  });

  it("lets support and finance through", async () => {
    for (const permissions of [SUPPORT, FINANCE]) {
      fetchMock.mockImplementation((url) =>
        Promise.resolve(String(url).includes("admin/payments") ? envelope([], { page: 1, per_page: 20, total: 0 }) : sessionFor(permissions)),
      );
      pathname = "/payments";
      const view = mount(<PaymentsPage />);
      expect(await screen.findByText("Tidak ada pembayaran.")).toBeTruthy();
      view.unmount();
    }
  });
});
