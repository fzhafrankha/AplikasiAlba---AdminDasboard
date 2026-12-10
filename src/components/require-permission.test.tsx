// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SessionProvider } from "@/lib/permissions";

import { RequirePermission } from "./require-permission";

const fetchMock = vi.fn<typeof fetch>();
const mounted = vi.fn();

function Child(): React.JSX.Element {
  mounted();
  return <p>isi rahasia</p>;
}

function session(permissions: string[]): Response {
  return Response.json({
    success: true,
    data: { user: { id: "u1", name: "A", email: "a@trevora.test", role: "admin", admin_roles: ["finance"], permissions } },
  });
}

function mount(fallback?: React.ReactNode): void {
  render(
    <SessionProvider>
      <RequirePermission anyOf={["settings.write", "admins.manage"]} fallback={fallback}>
        <Child />
      </RequirePermission>
    </SessionProvider>,
  );
}

beforeEach(() => {
  mounted.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("RequirePermission", () => {
  it("shows a skeleton and does not mount children while the session loads", () => {
    fetchMock.mockReturnValue(new Promise(() => undefined));
    mount();
    expect(screen.getByRole("status", { name: "Memuat" })).toBeTruthy();
    expect(mounted).not.toHaveBeenCalled();
  });

  it("shows the default Tidak punya akses and never mounts children when no permission matches", async () => {
    fetchMock.mockResolvedValue(session(["payments.read"]));
    mount();
    expect(await screen.findByText("Tidak punya akses")).toBeTruthy();
    expect(screen.queryByText("isi rahasia")).toBeNull();
    expect(mounted).not.toHaveBeenCalled();
  });

  it("shows a custom fallback instead of the default", async () => {
    fetchMock.mockResolvedValue(session([]));
    mount(<p>khusus super admin</p>);
    expect(await screen.findByText("khusus super admin")).toBeTruthy();
    expect(screen.queryByText("Tidak punya akses")).toBeNull();
    expect(mounted).not.toHaveBeenCalled();
  });

  it("mounts children when any one listed permission is held", async () => {
    fetchMock.mockResolvedValue(session(["admins.manage"]));
    mount();
    expect(await screen.findByText("isi rahasia")).toBeTruthy();
    expect(mounted).toHaveBeenCalled();
  });

  it("does not mount children on a session error", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ success: false, error: { code: "BACKEND_UNAVAILABLE", message: "x", details: null } }, { status: 503 }),
    );
    mount();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText("isi rahasia")).toBeNull();
    expect(mounted).not.toHaveBeenCalled();
  });
});
