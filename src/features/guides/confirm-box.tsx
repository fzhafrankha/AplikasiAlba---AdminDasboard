"use client";

import { useId } from "react";

import { Button } from "@/components/ui/button";

// Explicit confirmation, rendered in place next to the control that opened it. Focus starts on
// "Batal" so Enter never confirms by accident.
export function ConfirmBox({
  title,
  description,
  confirmLabel,
  pending,
  onConfirm,
  onCancel,
  children,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children?: React.ReactNode;
}): React.JSX.Element {
  const titleId = useId();
  const descId = useId();
  return (
    <div
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={descId}
      className="flex flex-col gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3"
    >
      <h4 id={titleId} className="text-sm font-medium">
        {title}
      </h4>
      <p id={descId} className="text-sm text-muted-foreground">
        {description}
      </p>
      {children}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="destructive" size="sm" disabled={pending} onClick={onConfirm}>
          {confirmLabel}
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={pending} onClick={onCancel} autoFocus>
          Batal
        </Button>
      </div>
    </div>
  );
}
