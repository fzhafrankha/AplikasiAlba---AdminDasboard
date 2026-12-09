// The review PATCH writes the decision (and notifies the traveller) BEFORE it signs the file url,
// so a 5xx does not prove that nothing was saved.
export const REVIEW_UNCERTAIN_MESSAGE = "Keputusan mungkin sudah tersimpan. Periksa daftar sebelum mengulang.";
export const STALE_FILTER_MESSAGE =
  "Dokumen ini tidak lagi muncul di daftar dengan filter saat ini; statusnya kemungkinan sudah berubah.";
