import { Button } from "@/components/ui/button";

// Inline confirmation for destructive actions (no modal primitive in the shared ui kit).
export function ConfirmBar({
  title,
  message,
  confirmLabel,
  pending,
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}): React.JSX.Element {
  return (
    <div role="alertdialog" aria-label={title} className="flex flex-col gap-3 rounded-lg border border-amber-500/50 bg-amber-500/10 p-3">
      <p className="text-sm">{message}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="destructive" disabled={pending} onClick={onConfirm}>
          {confirmLabel}
        </Button>
        <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>
          Batal
        </Button>
      </div>
    </div>
  );
}
