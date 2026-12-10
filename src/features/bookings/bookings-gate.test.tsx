// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let pathname = "/bookings";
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

import { BookingDetailPage } from "./booking-detail";
import { BookingsPage } from "./bookings-page";
import { CONFIRMED } from "./test-fixtures";

// Permission sets copied from the backend role matrix (internal/platform/authn/permissions.go).
const CONTENT = ["catalog.write", "visa.read", "visa.write", "schedules.read"];
const FINANCE = ["payments.read", "payments.write", "refunds.write", "bookings.read", "users.read"];
const SUPPORT = ["support.chat", "users.read", "bookings.read", "payments.read", "documents.read", "documents.review"];
const OPS = ["users.read", "bookings.read", "bookings.cancel", "documents.read", "documents.review"];

const ID = String(CONFIRMED.id);
const fetchMock = vi.fn<typeof fetch>();

function sessionFor(permissions: string[]): Response {
  return Response.json({
    success: true,
    data: { user: { id: "u1", name: "Tes", email: "t@trevora.test", role: "admin", admin_roles: [], permissions } },
  });
}
function serve(permissions: string[]): void {
  fetchMock.mockImplementation((url) => {
    const path = String(url);
    if (path.startsWith("/api/bff/admin/bookings")) {
      return Promise.resolve(Response.json({ success: true, data: [CONFIRMED], meta: { page: 1, per_page: 20, total: 1 } }));
    }
    if (path === `/api/bff/bookings/${ID}`) return Promise.resolve(Response.json({ success: true, data: CONFIRMED }));
    return Promise.resolve(sessionFor(permissions));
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
const bookingRequests = (): string[] =>
  fetchMock.mock.calls.map(([url]) => String(url)).filter((url) => url.includes("bookings"));

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("bookings area gate and cancel permission", () => {
  it("blocks a role without bookings.read on /bookings and /bookings/<id> and never calls the bookings API", async () => {
    serve(CONTENT);
    for (const [path, page] of [
      ["/bookings", <BookingsPage key="l" />],
      [`/bookings/${ID}`, <BookingDetailPage key="d" id={ID} />],
    ] as const) {
      pathname = path;
      const view = mount(page);
      expect(await screen.findByText("Tidak punya akses")).toBeTruthy();
      view.unmount();
    }
    expect(bookingRequests()).toHaveLength(0);
  });

  it.each([
    ["support", SUPPORT],
    ["finance", FINANCE],
  ])("%s (bookings.read only) sees the booking but no cancel button", async (_role, permissions) => {
    serve(permissions);
    pathname = `/bookings/${ID}`;
    mount(<BookingDetailPage id={ID} />);
    expect(await screen.findByText("Jumlah peserta")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Batalkan booking" })).toBeNull();
  });

  it("ops (bookings.cancel) sees the cancel button", async () => {
    serve(OPS);
    pathname = `/bookings/${ID}`;
    mount(<BookingDetailPage id={ID} />);
    expect(await screen.findByRole("button", { name: "Batalkan booking" })).toBeTruthy();
  });

  it("finance reaches the list", async () => {
    serve(FINANCE);
    pathname = "/bookings";
    mount(<BookingsPage />);
    expect(await screen.findByRole("table", { name: "Daftar pemesanan" })).toBeTruthy();
  });
});
