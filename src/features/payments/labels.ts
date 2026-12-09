const STATUS_LABELS: Readonly<Record<string, string>> = {
  submitted: "Menunggu verifikasi",
  paid: "Lunas",
  rejected: "Ditolak",
  refunded: "Direfund",
  partially_refunded: "Refund sebagian",
};

// Unknown (newer) statuses fall back to the raw key.
export function statusLabel(status: string): string {
  return Object.hasOwn(STATUS_LABELS, status) ? (STATUS_LABELS[status] as string) : status;
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(date);
}
