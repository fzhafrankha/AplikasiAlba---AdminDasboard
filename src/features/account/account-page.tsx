"use client";

import { type FormEvent, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NAME_MAX_LENGTH, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/features/users/constants";
import { goToLogin, request } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { useSession } from "@/lib/permissions";
import { useSubmitOnce } from "@/lib/use-submit-once";

import { BackupEmailCard } from "./backup-email-card";

const CARD = "flex flex-col gap-3 rounded-xl p-4 ring-1 ring-foreground/10";

function send(path: string, method: "POST" | "PATCH", body?: unknown): Promise<Response> {
  return request(path, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
}

function Alert({ text }: { text: string | null }): React.JSX.Element | null {
  return text === null ? null : (
    <p role="alert" className="text-sm text-destructive">
      {text}
    </p>
  );
}

function ProfileForm(): React.JSX.Element {
  const { user, adminRoles, reload } = useSession();
  const [name, setName] = useState(user?.name ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const trimmed = name.trim();

  const { run, pending } = useSubmitOnce(async (): Promise<void> => {
    setSaved(false);
    if (trimmed === "") return setError("Nama wajib diisi.");
    if (trimmed.length > NAME_MAX_LENGTH) return setError(`Nama maksimal ${NAME_MAX_LENGTH} karakter.`);
    setError(null);
    try {
      await send("/api/bff/me", "PATCH", { name: trimmed });
    } catch (err) {
      return setError(errorMessage(err));
    }
    setSaved(true);
    reload();
  });

  return (
    <form
      noValidate
      className={CARD}
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        void run();
      }}
    >
      <h2 className="font-semibold">Profil</h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Email</dt>
        <dd className="min-w-0 break-all">{user?.email}</dd>
        <dt className="text-muted-foreground">Peran</dt>
        <dd>{adminRoles.join(", ") || "-"}</dd>
      </dl>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="account-name">Nama</Label>
        <Input id="account-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
      </div>
      <div>
        <Button type="submit" disabled={pending || trimmed === user?.name}>
          Simpan nama
        </Button>
      </div>
      <Alert text={error} />
      {saved ? (
        <p role="status" className="text-sm">
          Nama diperbarui.
        </p>
      ) : null}
    </form>
  );
}

const EMPTY = { current: "", next: "", again: "" };

function PasswordForm(): React.JSX.Element {
  const [values, setValues] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  function problem(): string | null {
    if (values.current === "") return "Kata sandi saat ini wajib diisi.";
    if (values.next.length < PASSWORD_MIN_LENGTH || values.next.length > PASSWORD_MAX_LENGTH) {
      return `Kata sandi baru minimal ${PASSWORD_MIN_LENGTH} dan maksimal ${PASSWORD_MAX_LENGTH} karakter.`;
    }
    return values.next === values.again ? null : "Ulangan kata sandi baru tidak sama.";
  }

  const { run, pending } = useSubmitOnce(async (): Promise<void> => {
    const invalid = problem();
    setError(invalid);
    if (invalid !== null) return;
    try {
      await send("/api/auth/change-password", "POST", { current_password: values.current, new_password: values.next });
    } catch (err) {
      return setError(errorMessage(err));
    }
    setDone(true);
  });

  const field = (key: keyof typeof EMPTY, label: string, autoComplete: string): React.JSX.Element => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`account-password-${key}`}>{label}</Label>
      <Input
        id={`account-password-${key}`}
        type="password"
        autoComplete={autoComplete}
        value={values[key]}
        onChange={(e) => setValues({ ...values, [key]: e.target.value })}
      />
    </div>
  );

  if (done) {
    return (
      <section className={CARD}>
        <p role="status" className="text-sm">
          Kata sandi sudah diganti. Masuk lagi dengan kata sandi baru dan kode TOTP.
        </p>
        <div>
          <Button type="button" onClick={goToLogin}>
            Masuk lagi
          </Button>
        </div>
      </section>
    );
  }

  return (
    <form
      noValidate
      method="post"
      className={CARD}
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        void run();
      }}
    >
      <h2 className="font-semibold">Ganti kata sandi</h2>
      <p className="text-sm text-muted-foreground">Setelah diganti, Anda harus masuk lagi. Perangkat lain keluar paling lambat 15 menit kemudian.</p>
      {field("current", "Kata sandi saat ini", "current-password")}
      {field("next", "Kata sandi baru", "new-password")}
      {field("again", "Ulangi kata sandi baru", "new-password")}
      <div>
        <Button type="submit" disabled={pending}>
          Ganti kata sandi
        </Button>
      </div>
      <Alert text={error} />
    </form>
  );
}

function SessionsCard(): React.JSX.Element {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { run, pending } = useSubmitOnce(async (): Promise<void> => {
    setError(null);
    try {
      await send("/api/auth/logout-all", "POST");
    } catch (err) {
      return setError(errorMessage(err));
    }
    goToLogin();
  });

  return (
    <section className={CARD}>
      <h2 className="font-semibold">Keamanan</h2>
      <p className="text-sm text-muted-foreground">Verifikasi dua langkah (TOTP) wajib dan aktif untuk akun admin.</p>
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm">Perangkat ini keluar sekarang, perangkat lain paling lambat 15 menit lagi.</p>
          <Button type="button" variant="destructive" disabled={pending} onClick={() => void run()}>
            Ya, keluarkan semua
          </Button>
          <Button type="button" variant="outline" disabled={pending} onClick={() => setConfirming(false)}>
            Batal
          </Button>
        </div>
      ) : (
        <div>
          <Button type="button" variant="outline" onClick={() => setConfirming(true)}>
            Keluar dari semua perangkat
          </Button>
        </div>
      )}
      <Alert text={error} />
    </section>
  );
}

export function AccountPage(): React.JSX.Element {
  return (
    <div className="flex max-w-xl flex-col gap-4">
      <h1 className="text-2xl font-semibold">Akun saya</h1>
      <ProfileForm />
      <PasswordForm />
      <BackupEmailCard />
      <SessionsCard />
    </div>
  );
}
