export const REFUND_STATUS_LABELS: Readonly<Record<string, string>> = {
  pending: "Menunggu transfer",
  completed: "Selesai",
  cancelled: "Dibatalkan",
};

export function statusLabel(status: string): string {
  return Object.hasOwn(REFUND_STATUS_LABELS, status) ? (REFUND_STATUS_LABELS[status] as string) : status;
}

export function formatWhen(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
}
