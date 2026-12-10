"use client";

import { useQuery } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { publicConfig } from "@/config/public";
import { request } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { useSubmitOnce } from "@/lib/use-submit-once";

const URL = "/api/bff/me/mfa-email";
const statusSchema = z.object({ data: z.object({ email: z.string(), verified: z.boolean() }) });

async function readStatus(): Promise<{ email: string; verified: boolean }> {
  return statusSchema.parse(await (await request(URL)).json()).data;
}

function send(path: string, body: unknown): Promise<Response> {
  return request(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}

// The second address that can receive a sign-in code when the authenticator is not at hand.
export function BackupEmailCard(): React.JSX.Element {
  const status = useQuery({ queryKey: ["admin", "account", "mfa-email"], queryFn: readStatus });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function act(path: string, body: unknown, done: () => void): Promise<void> {
    setError(null);
    try {
      await send(path, body);
    } catch (err) {
      return setError(errorMessage(err));
    }
    done();
    await status.refetch();
  }

  const save = useSubmitOnce(async (): Promise<void> => {
    if (!z.email().safeParse(email.trim()).success) return setError("Email tidak valid.");
    if (password === "") return setError("Kata sandi akun wajib diisi.");
    await act(URL, { email: email.trim(), current_password: password }, () => setPassword(""));
  });

  const verify = useSubmitOnce(async (): Promise<void> => {
    if (!new RegExp(`^\\d{${publicConfig.otpCodeLength}}$`).test(code)) {
      return setError(`Kode harus ${publicConfig.otpCodeLength} digit angka.`);
    }
    await act(`${URL}/verify`, { code }, () => setCode(""));
  });

  const submit = (run: () => Promise<unknown>) => (event: FormEvent) => {
    event.preventDefault();
    void run();
  };

  const saved = status.data;
  const pendingCode = saved !== undefined && saved.email !== "" && !saved.verified;

  return (
    <section className="flex flex-col gap-3 rounded-xl p-4 ring-1 ring-foreground/10">
      <h2 className="font-semibold">Email cadangan</h2>
      <p className="text-sm text-muted-foreground">
        Dipakai untuk masuk saat authenticator tidak ada. Pakai kotak surat yang berbeda dari email akun dan hanya bisa
        dibuka oleh Anda.
      </p>
      {status.isError ? (
        <p role="alert" className="text-sm text-destructive">
          {errorMessage(status.error)}
        </p>
      ) : null}
      {saved !== undefined && saved.email !== "" ? (
        <p role="status" className="text-sm break-all">
          {saved.email} · {saved.verified ? "aktif" : "belum diverifikasi"}
        </p>
      ) : null}

      <form noValidate method="post" className="flex flex-col gap-3" onSubmit={submit(save.run)}>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="backup-email">Alamat email cadangan</Label>
          <Input id="backup-email" type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="backup-password">Kata sandi akun</Label>
          <Input
            id="backup-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <div>
          <Button type="submit" variant="outline" disabled={save.pending}>
            Kirim kode
          </Button>
        </div>
      </form>

      {pendingCode ? (
        <form noValidate method="post" className="flex flex-col gap-3" onSubmit={submit(verify.run)}>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="backup-code">Kode dari email cadangan</Label>
            <Input
              id="backup-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </div>
          <div>
            <Button type="submit" disabled={verify.pending}>
              Verifikasi email
            </Button>
          </div>
        </form>
      ) : null}

      {error !== null ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </section>
  );
}
