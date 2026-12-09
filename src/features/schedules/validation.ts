import { publicConfig } from "@/config/public";

import {
  CANCEL_REASON_MAX, CANCEL_REASON_MIN, CAPACITY_MAX, CAPACITY_MIN, DESCRIPTION_MAX, MEETING_POINT_MAX, PRICE_MAX_DECIMALS, TITLE_MAX, TITLE_MIN,
} from "./constants";
import type { ScheduleEdit } from "./queries";
import type { Schedule } from "./schemas";

export type EditForm = {
  title: string;
  description: string;
  date: string;
  start_time: string;
  end_time: string;
  capacity: string;
  price: string;
  meeting_point: string;
};

export function formFromSchedule(s: Schedule): EditForm {
  return {
    title: s.title,
    description: s.description ?? "",
    date: s.date,
    start_time: s.start_time,
    end_time: s.end_time,
    capacity: String(s.capacity),
    price: s.price,
    meeting_point: s.meeting_point ?? "",
  };
}

export type EditResult = { ok: true; changes: ScheduleEdit } | { ok: false; message: string };

const INTEGER = /^\d+$/;
const DECIMAL = new RegExp(`^\\d+(?:\\.\\d{1,${PRICE_MAX_DECIMALS}})?$`);

// Validates the form against the backend limits and returns ONLY the fields that differ from the
// current schedule (the PATCH is partial). Nothing is sent when this fails or finds no change.
export function buildEdit(form: EditForm, current: Schedule): EditResult {
  const fail = (message: string): EditResult => ({ ok: false, message });
  const title = form.title.trim();
  if (title.length < TITLE_MIN || title.length > TITLE_MAX) return fail(`Judul harus ${TITLE_MIN} sampai ${TITLE_MAX} karakter.`);
  if (form.description.length > DESCRIPTION_MAX) return fail(`Deskripsi maksimal ${DESCRIPTION_MAX} karakter.`);
  if (form.meeting_point.length > MEETING_POINT_MAX) return fail(`Titik kumpul maksimal ${MEETING_POINT_MAX} karakter.`);
  if (form.date === "" || form.start_time === "" || form.end_time === "") return fail("Tanggal, jam mulai, dan jam selesai wajib diisi.");
  if (form.end_time <= form.start_time) return fail("Jam selesai harus setelah jam mulai.");

  const capacityText = form.capacity.trim();
  const capacity = Number(capacityText);
  if (!INTEGER.test(capacityText) || capacity < CAPACITY_MIN || capacity > CAPACITY_MAX) {
    return fail(`Kapasitas harus bilangan bulat ${CAPACITY_MIN} sampai ${CAPACITY_MAX}.`);
  }
  if (capacity < current.booked_count) return fail(`Kapasitas tidak boleh di bawah jumlah peserta terdaftar (${current.booked_count}).`);

  const priceText = form.price.trim();
  if (!DECIMAL.test(priceText) || Number(priceText) <= 0) return fail("Harga harus berupa angka lebih dari 0.");
  if ((publicConfig.moneyZeroDecimalCurrencies as readonly string[]).includes(current.currency) && priceText.includes(".")) {
    return fail(`Harga untuk mata uang ${current.currency} harus bilangan bulat.`);
  }

  const changes: ScheduleEdit = {};
  if (title !== current.title) changes.title = title;
  if (form.description !== (current.description ?? "")) changes.description = form.description;
  if (form.date !== current.date) changes.date = form.date;
  if (form.start_time !== current.start_time) changes.start_time = form.start_time;
  if (form.end_time !== current.end_time) changes.end_time = form.end_time;
  if (capacity !== current.capacity) changes.capacity = capacity;
  if (Number(priceText) !== Number(current.price)) changes.price = Number(priceText);
  if (form.meeting_point !== (current.meeting_point ?? "")) changes.meeting_point = form.meeting_point;
  if (Object.keys(changes).length === 0) return fail("Tidak ada perubahan untuk disimpan.");
  return { ok: true, changes };
}

export function validateCancelReason(reason: string): string | null {
  const trimmed = reason.trim();
  if (trimmed.length < CANCEL_REASON_MIN || trimmed.length > CANCEL_REASON_MAX) {
    return `Alasan pembatalan harus ${CANCEL_REASON_MIN} sampai ${CANCEL_REASON_MAX} karakter.`;
  }
  return null;
}
