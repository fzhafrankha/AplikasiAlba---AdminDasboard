"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { publicConfig } from "@/config/public";
import { ApiError, request } from "@/lib/api";

import { authErrorMessage, FALLBACK_AUTH_ERROR } from "./messages";
import { forgotSchema, type ForgotValues, resetSchema, type ResetValues } from "./schemas";
import { useHydrated } from "./use-hydrated";

const JSON_HEADERS = { "content-type": "application/json" };

type Step = { kind: "email" } | { kind: "code"; email: string } | { kind: "done" };

export function ForgotForm(): React.JSX.Element {
  const hydrated = useHydrated();
  const [step, setStep] = useState<Step>({ kind: "email" });
  const [error, setError] = useState<string | null>(null);
  const email = useForm<ForgotValues>({ resolver: zodResolver(forgotSchema), defaultValues: { email: "" } });
  const reset = useForm<ResetValues>({
    resolver: zodResolver(resetSchema),
    defaultValues: { code: "", new_password: "" },
  });

  async function send(path: string, body: unknown, next: Step): Promise<void> {
    setError(null);
    try {
      await request(path, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });
      setStep(next);
    } catch (err) {
      setError(err instanceof ApiError ? authErrorMessage(err.code) : FALLBACK_AUTH_ERROR);
    }
  }

  const alert = error ? (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  ) : null;

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>Lupa kata sandi</CardTitle>
        <CardDescription>
          {step.kind === "email"
            ? "Kami kirim kode ke email akun Anda."
            : step.kind === "code"
              ? "Kalau email itu terdaftar, kodenya sudah dikirim. Kode berlaku 10 menit."
              : "Kata sandi sudah diganti. Silakan masuk."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {step.kind === "email" ? (
          <form
            key="email"
            method="post"
            noValidate
            className="flex flex-col gap-4"
            onSubmit={email.handleSubmit((v) => send("/api/auth/forgot-password", v, { kind: "code", email: v.email }))}
          >
            <div className="flex flex-col gap-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" autoComplete="username" {...email.register("email")} />
              {email.formState.errors.email ? (
                <p className="text-sm text-destructive">{email.formState.errors.email.message}</p>
              ) : null}
            </div>
            {alert}
            <Button type="submit" disabled={!hydrated || email.formState.isSubmitting}>
              Kirim kode
            </Button>
          </form>
        ) : step.kind === "code" ? (
          <form
            key="code"
            method="post"
            noValidate
            className="flex flex-col gap-4"
            onSubmit={reset.handleSubmit((v) =>
              send("/api/auth/reset-password", { email: step.email, ...v }, { kind: "done" }),
            )}
          >
            <div className="flex flex-col gap-2">
              <Label htmlFor="code">{`Kode ${publicConfig.otpCodeLength} digit`}</Label>
              <Input id="code" inputMode="numeric" autoComplete="one-time-code" {...reset.register("code")} />
              {reset.formState.errors.code ? (
                <p className="text-sm text-destructive">{reset.formState.errors.code.message}</p>
              ) : null}
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="new_password">Kata sandi baru</Label>
              <Input id="new_password" type="password" autoComplete="new-password" {...reset.register("new_password")} />
              {reset.formState.errors.new_password ? (
                <p className="text-sm text-destructive">{reset.formState.errors.new_password.message}</p>
              ) : null}
            </div>
            {alert}
            <Button type="submit" disabled={!hydrated || reset.formState.isSubmitting}>
              Ganti kata sandi
            </Button>
          </form>
        ) : null}
        <Link href="/login" className="text-center text-sm underline">
          {step.kind === "done" ? "Masuk" : "Kembali ke masuk"}
        </Link>
      </CardContent>
    </Card>
  );
}
