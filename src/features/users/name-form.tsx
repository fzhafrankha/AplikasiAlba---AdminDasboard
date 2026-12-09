"use client";

import { type FormEvent, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { NAME_MAX_LENGTH } from "./constants";
import { Feedback } from "./feedback";
import { updateUser } from "./queries";
import type { UserView } from "./schemas";
import { useUserAction } from "./use-user-action";

export function NameForm({ user }: { user: UserView }): React.JSX.Element {
  const [name, setName] = useState(user.name);
  const [validation, setValidation] = useState<string | null>(null);
  const action = useUserAction((value: string) => updateUser(user.id, { name: value }), "Nama diperbarui.");
  const trimmed = name.trim();

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (trimmed === "") return setValidation("Nama wajib diisi.");
    if (trimmed.length > NAME_MAX_LENGTH) return setValidation(`Nama maksimal ${NAME_MAX_LENGTH} karakter.`);
    setValidation(null);
    await action.run(trimmed);
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3 rounded-xl p-4 ring-1 ring-foreground/10">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="user-name">Nama</Label>
        <Input id="user-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
      </div>
      <div>
        <Button type="submit" disabled={action.pending || trimmed === user.name}>
          Simpan nama
        </Button>
      </div>
      {validation !== null ? (
        <p role="alert" className="text-sm text-destructive">
          {validation}
        </p>
      ) : (
        <Feedback error={action.error} notice={action.notice} />
      )}
    </form>
  );
}
