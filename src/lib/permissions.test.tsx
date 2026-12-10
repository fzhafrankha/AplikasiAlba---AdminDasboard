// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "./api";
import { ALL_PERMISSIONS, SessionProvider, useCan, useSession } from "./permissions";

const fetchMock = vi.fn<typeof fetch>();

function sessionOf(adminRoles: string[], permissions: string[]): Response {
  return Response.json({
    success: true,
    data: {
      user: { id: "u1", name: "Admin", email: "a@trevora.test", role: "admin", admin_roles: adminRoles, permissions },
    },
  });
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Probe(): React.JSX.Element {
  const session = useSession();
  const canPay = useCan("payments.write");
  const canAny = useCan("payments.write", "catalog.write");
  const canNone = useCan();
  return (
    <div>
      <p data-testid="status">{session.status}</p>
      <p data-testid="roles">{session.adminRoles.join(",")}</p>
      <p data-testid="count">{session.permissions.size}</p>
      <p data-testid="pay">{String(canPay)}</p>
      <p data-testid="any">{String(canAny)}</p>
      <p data-testid="none">{String(canNone)}</p>
      <p data-testid="error">{session.error instanceof ApiError ? session.error.code : (session.error?.message ?? "none")}</p>
      <button type="button" onClick={session.reload}>
        reload
      </button>
    </div>
  );
}

function text(id: string): string | null {
  return screen.getByTestId(id).textContent;
}

describe("SessionProvider / useCan", () => {
  it("is false while loading, then false for a content session on payments.write", async () => {
    fetchMock.mockResolvedValue(sessionOf(["content"], ["catalog.write", "visa.read", "visa.write", "schedules.read"]));
    render(
      <SessionProvider>
        <Probe />
      </SessionProvider>,
    );
    expect(text("status")).toBe("loading");
    expect(text("pay")).toBe("false");
    await screen.findByText("ready");
    expect(text("roles")).toBe("content");
    expect(text("pay")).toBe("false");
    expect(text("any")).toBe("true"); // catalog.write
    expect(text("none")).toBe("false");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/auth/session");
  });

  it("is true for a finance session", async () => {
    fetchMock.mockResolvedValue(sessionOf(["finance"], ["payments.read", "payments.write", "refunds.write"]));
    render(
      <SessionProvider>
        <Probe />
      </SessionProvider>,
    );
    await screen.findByText("ready");
    expect(text("pay")).toBe("true");
  });

  it("ignores unknown permission strings instead of throwing", async () => {
    fetchMock.mockResolvedValue(sessionOf(["finance"], ["payments.write", "future.thing"]));
    render(
      <SessionProvider>
        <Probe />
      </SessionProvider>,
    );
    await screen.findByText("ready");
    expect(text("count")).toBe("1");
    expect(text("pay")).toBe("true");
  });

  it("tolerates omitted admin_roles/permissions (backend omitempty)", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ success: true, data: { user: { id: "u1", name: "A", email: "a@a.test", role: "admin" } } }),
    );
    render(
      <SessionProvider>
        <Probe />
      </SessionProvider>,
    );
    await screen.findByText("ready");
    expect(text("count")).toBe("0");
  });

  it("is unauthenticated (no permissions) on 401 and on 403", async () => {
    for (const status of [401, 403]) {
      fetchMock.mockResolvedValue(
        Response.json({ success: false, error: { code: "UNAUTHENTICATED", message: "x", details: null } }, { status }),
      );
      const { unmount } = render(
        <SessionProvider>
          <Probe />
        </SessionProvider>,
      );
      await screen.findByText("unauthenticated");
      expect(text("pay")).toBe("false");
      expect(text("error")).toBe("none");
      unmount();
    }
  });

  it("is a retryable error (not unauthenticated) on a 503, still without permissions", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ success: false, error: { code: "BACKEND_UNAVAILABLE", message: "x", details: null } }, { status: 503 }),
    );
    render(
      <SessionProvider>
        <Probe />
      </SessionProvider>,
    );
    await screen.findByText("error");
    expect(text("pay")).toBe("false");
    expect(text("error")).toBe("BACKEND_UNAVAILABLE");

    fetchMock.mockResolvedValueOnce(sessionOf(["finance"], ["payments.write"]));
    await userEvent.click(screen.getByRole("button", { name: "reload" }));
    await screen.findByText("ready");
    expect(text("pay")).toBe("true");
    expect(text("error")).toBe("none");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("is an error (fail closed) on a network failure", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    render(
      <SessionProvider>
        <Probe />
      </SessionProvider>,
    );
    await screen.findByText("error");
    expect(text("pay")).toBe("false");
  });

  it("is an error (fail closed) on a malformed response", async () => {
    fetchMock.mockResolvedValue(Response.json({ success: true, data: { user: 5 } }));
    render(
      <SessionProvider>
        <Probe />
      </SessionProvider>,
    );
    await screen.findByText("error");
    expect(text("pay")).toBe("false");
  });
});

describe("ALL_PERMISSIONS", () => {
  it("lists the 26 backend permission names", () => {
    expect(ALL_PERMISSIONS).toHaveLength(26);
    expect(new Set(ALL_PERMISSIONS).size).toBe(26);
    expect(ALL_PERMISSIONS).toContain("payments.write");
    expect(ALL_PERMISSIONS).toContain("trips.read");
  });
});
