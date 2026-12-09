export const DOCUMENT_STATUS_LABELS: Readonly<Record<string, string>> = {
  uploaded: "Diunggah",
  verified: "Terverifikasi",
  rejected: "Ditolak",
};

// document.CreateRequest.Type oneof.
export const DOCUMENT_TYPE_LABELS: Readonly<Record<string, string>> = {
  passport: "Paspor",
  visa: "Visa",
  flight_ticket: "Tiket pesawat",
  hotel_booking: "Pemesanan hotel",
  travel_insurance: "Asuransi perjalanan",
  identity_card: "Kartu identitas",
  photo: "Foto",
  bank_statement: "Rekening koran",
  other: "Lainnya",
};

export const VERIFIED_BY_LABELS: Readonly<Record<string, string>> = {
  admin: "Admin",
  traveller: "Traveller sendiri",
};

export function labelFor(map: Readonly<Record<string, string>>, key: string): string {
  return Object.hasOwn(map, key) ? (map[key] as string) : key;
}

export function formatWhen(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
}
