"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, request } from "@/lib/api";

import { authErrorMessage, FALLBACK_AUTH_ERROR } from "./messages";
import { MfaForm } from "./mfa-form";
import { type LoginValues, loginResultSchema, loginSchema, totpSetupResultSchema } from "./schemas";
import { TotpSetup } from "./totp-setup";
import { useHydrated } from "./use-hydrated";

const HOME_PATH = "/";
const SESSION_URL = "/api/auth/session";
const JSON_HEADERS = { "content-type": "application/json" };

type Step =
  | { kind: "credentials" }
  | { kind: "setup"; secret: string; otpauthUrl: string }
  | { kind: "code"; emailAvailable: boolean };

export function LoginForm(): React.JSX.Element {
  const router = useRouter();
  const hydrated = useHydrated();
  const [step, setStep] = useState<Step>({ kind: "credentials" });
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({ resolver: zodResolver(loginSchema), defaultValues: { identifier: "", password: "" } });

  // trevora_exp outlives the access token by design, so only the server can say "logged in".
  useEffect(() => {
    const controller = new AbortController();
    fetch(SESSION_URL, { credentials: "same-origin", signal: controller.signal })
      .then((res) => {
        if (res.ok) router.replace(HOME_PATH);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [router]);

  async function submit(values: LoginValues): Promise<void> {
    setError(null);
    try {
      const res = await request("/api/auth/login", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify(values),
      });
      const login = loginResultSchema.parse(await res.json());
      if (!login.data.mfa_setup_required) return setStep({ kind: "code", emailAvailable: login.data.mfa_email_available });
      const setup = totpSetupResultSchema.parse(
        await (await request("/api/auth/mfa/setup", { method: "POST", headers: JSON_HEADERS, body: "{}" })).json(),
      );
      setStep({ kind: "setup", secret: setup.data.secret, otpauthUrl: setup.data.otpauth_url });
    } catch (err) {
      setError(err instanceof ApiError ? authErrorMessage(err.code) : FALLBACK_AUTH_ERROR);
    }
  }

  function backToCredentials(message: string): void {
    setError(message);
    setStep({ kind: "credentials" });
  }

  const onVerified = (): void => router.replace(HOME_PATH);

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>{step.kind === "credentials" ? "Masuk" : "Verifikasi dua langkah"}</CardTitle>
        <CardDescription>
          {step.kind === "credentials"
            ? "Dasbor admin Trevora"
            : step.kind === "code" && step.emailAvailable
              ? "Masukkan kode verifikasi Anda."
              : "Masukkan kode dari aplikasi autentikator Anda."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {step.kind === "credentials" ? (
          <form method="post" onSubmit={handleSubmit(submit)} noValidate className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="identifier">Email atau nomor HP</Label>
              <Input id="identifier" autoComplete="username" {...register("identifier")} />
              {errors.identifier ? <p className="text-sm text-destructive">{errors.identifier.message}</p> : null}
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="password">Kata sandi</Label>
              <Input id="password" type="password" autoComplete="current-password" {...register("password")} />
              {errors.password ? <p className="text-sm text-destructive">{errors.password.message}</p> : null}
            </div>
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            <Button type="submit" disabled={!hydrated || isSubmitting}>
              Masuk
            </Button>
            <Link href="/forgot-password" className="text-center text-sm underline">
              Lupa kata sandi?
            </Link>
          </form>
        ) : step.kind === "setup" ? (
          <TotpSetup
            secret={step.secret}
            otpauthUrl={step.otpauthUrl}
            onVerified={onVerified}
            onExpired={backToCredentials}
          />
        ) : (
          <MfaForm emailAvailable={step.emailAvailable} onVerified={onVerified} onExpired={backToCredentials} />
        )}
      </CardContent>
    </Card>
  );
}
