"use client";

import { useId, useState } from "react";

import { Button } from "@/components/ui/button";

import { ConfirmPanel } from "./confirm-panel";
import { Feedback } from "./feedback";
import { labelFor, REASONS, STATUS_LABELS } from "./labels";
import { updateUser } from "./queries";
import type { UserView } from "./schemas";
import { useUserAction } from "./use-user-action";

type Disabling = "inactive" | "suspended";

const DISABLING: Record<Disabling, { button: string; confirm: string; title: string; done: string }> = {
  inactive: { button: "Nonaktifkan", confirm: "Ya, nonaktifkan", title: "Nonaktifkan", done: "Pengguna dinonaktifkan. Sesinya dicabut segera." },
  suspended: { button: "Tangguhkan", confirm: "Ya, tangguhkan", title: "Tangguhkan", done: "Pengguna ditangguhkan. Sesinya dicabut segera." },
};
const ACTIVATED = "Pengguna diaktifkan kembali.";

// Status changes. Disabling or suspending needs an explicit confirmation (sessions are revoked
// immediately by the backend); re-activating does not. The backend forbids disabling yourself.
export function StatusActions({ user, isSelf }: { user: UserView; isSelf: boolean }): React.JSX.Element {
  const [confirming, setConfirming] = useState<Disabling | null>(null);
  const reasonId = useId();
  const action = useUserAction(
    (status: string) => updateUser(user.id, { status }),
    (status) => (status === "active" ? ACTIVATED : DISABLING[status as Disabling].done),
  );

  async function confirm(status: Disabling): Promise<void> {
    if ((await action.run(status)) !== undefined) setConfirming(null);
  }

  return (
    <section aria-label="Status akun" className="flex flex-col gap-3 rounded-xl p-4 ring-1 ring-foreground/10">
      <h3 className="text-sm font-medium">Status akun: {labelFor(STATUS_LABELS, user.status)}</h3>
      <div className="flex flex-wrap gap-2">
        {user.status !== "active" ? (
          <Button type="button" variant="outline" disabled={action.pending} onClick={() => void action.run("active")}>
            Aktifkan
          </Button>
        ) : null}
        {(Object.keys(DISABLING) as Disabling[])
          .filter((status) => status !== user.status)
          .map((status) => (
            <Button
              key={status}
              type="button"
              variant="destructive"
              disabled={isSelf || action.pending}
              aria-describedby={isSelf ? reasonId : undefined}
              title={isSelf ? REASONS.disableSelf : undefined}
              onClick={() => setConfirming(status)}
            >
              {DISABLING[status].button}
            </Button>
          ))}
      </div>
      {isSelf ? (
        <p id={reasonId} className="text-xs text-muted-foreground">
          {REASONS.disableSelf}
        </p>
      ) : null}
      {confirming !== null ? (
        <ConfirmPanel
          title={`${DISABLING[confirming].title} ${user.name}?`}
          description={`Status saat ini: ${labelFor(STATUS_LABELS, user.status)}. Status baru: ${labelFor(STATUS_LABELS, confirming)}. ${REASONS.sessionsRevoked} Akun tidak dapat login sampai diaktifkan kembali.`}
          confirmLabel={DISABLING[confirming].confirm}
          pending={action.pending}
          onConfirm={() => void confirm(confirming)}
          onCancel={() => setConfirming(null)}
        />
      ) : null}
      <Feedback error={action.error} notice={action.notice} />
    </section>
  );
}
