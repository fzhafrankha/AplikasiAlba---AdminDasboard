import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { LoginForm } from "./login-form";
import { MfaForm } from "./mfa-form";
import { TotpSetup } from "./totp-setup";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));

// Server HTML is what a user can submit before hydration: it must never produce a GET with secrets.
function forms(html: string): string[] {
  return html.match(/<form\b[^>]*>/g) ?? [];
}
function submitButtons(html: string): string[] {
  return html.match(/<button\b[^>]*type="submit"[^>]*>/g) ?? [];
}

describe("server-rendered auth forms", () => {
  const noop = (): void => undefined;
  const cases: Array<[string, string]> = [
    ["login form", renderToString(<LoginForm />)],
    ["MFA code form", renderToString(<MfaForm onVerified={noop} onExpired={noop} />)],
    ["TOTP setup form", renderToString(<TotpSetup secret="S" otpauthUrl="otpauth://totp/x" onVerified={noop} onExpired={noop} />)],
  ];

  it.each(cases)("%s: method=post, submit disabled before hydration", (_name, html) => {
    expect(forms(html).length).toBeGreaterThan(0);
    for (const form of forms(html)) {
      expect(form).toContain('method="post"');
      expect(form).not.toMatch(/action=/);
    }
    expect(submitButtons(html).length).toBeGreaterThan(0);
    for (const button of submitButtons(html)) expect(button).toMatch(/\sdisabled(=|\s|>)/);
  });
});
