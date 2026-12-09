export const PAYOUT_STATUS_LABELS: Readonly<Record<string, string>> = {
  pending: "Menunggu transfer",
  paid: "Dibayar",
  cancelled: "Dibatalkan",
};

export function statusLabel(status: string): string {
  return Object.hasOwn(PAYOUT_STATUS_LABELS, status) ? (PAYOUT_STATUS_LABELS[status] as string) : status;
}

export function formatWhen(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
}

const SHORT_ID_LENGTH = 8;
export function shortId(id: string): string {
  return id.slice(0, SHORT_ID_LENGTH);
}
