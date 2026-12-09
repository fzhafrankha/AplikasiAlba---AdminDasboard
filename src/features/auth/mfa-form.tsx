"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { publicConfig } from "@/config/public";
import { ApiError, request } from "@/lib/api";

import { authErrorMessage } from "./messages";
import { type MfaCodeValues, mfaCodeSchema } from "./schemas";
import { useHydrated } from "./use-hydrated";

type Props = {
  onVerified: () => void;
  // The mfa cookie is gone or expired: the parent returns to the credentials step.
  onExpired: (message: string) => void;
};

const LOCKED_CODE = "TOO_MANY_MFA_ATTEMPTS";
const EXPIRED_CODES = new Set(["INVALID_MFA_TOKEN", "MFA_NOT_SETUP", "MFA_ALREADY_ENABLED"]);

export function MfaForm({ onVerified, onExpired }: Props): React.JSX.Element {
  const hydrated = useHydrated();
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<MfaCodeValues>({ resolver: zodResolver(mfaCodeSchema), defaultValues: { code: "" } });

  async function submit(values: MfaCodeValues): Promise<void> {
    setError(null);
    try {
      await request("/api/auth/mfa/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: values.code }),
      });
      onVerified();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "";
      if (EXPIRED_CODES.has(code)) return onExpired(authErrorMessage(code));
      if (code === LOCKED_CODE) setLocked(true);
      reset({ code: "" });
      setError(authErrorMessage(code));
    }
  }

  const message = errors.code?.message ?? error;
  return (
    <form method="post" onSubmit={handleSubmit(submit)} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="mfa-code">Kode verifikasi {publicConfig.totpCodeLength} digit</Label>
        <Input
          id="mfa-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          aria-invalid={message ? true : undefined}
          disabled={locked}
          {...register("code")}
        />
        {message ? (
          <p role="alert" className="text-sm text-destructive">
            {message}
          </p>
        ) : null}
      </div>
      <Button type="submit" disabled={!hydrated || locked || isSubmitting}>
        Verifikasi
      </Button>
    </form>
  );
}
