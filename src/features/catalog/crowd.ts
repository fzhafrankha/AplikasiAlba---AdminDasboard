import {
  CROWD_LEVEL_MAX,
  CROWD_LEVEL_MIN,
  CROWD_MAX_SLOTS,
  DAY_LABELS,
  DAYS_IN_WEEK,
  HOURS_IN_DAY,
} from "./constants";

export type CrowdSlot = { day_of_week: number; hour: number; level: number };
export type SlotCheck = { ok: true; slots: CrowdSlot[] } | { ok: false; message: string };

const DIGITS = /^\d+$/;

export const cellIndex = (day: number, hour: number): number => day * HOURS_IN_DAY + hour;
export const emptyCells = (): string[] => Array.from({ length: CROWD_MAX_SLOTS }, () => "");

const where = (day: number, hour: number): string => `${DAY_LABELS[day] ?? day}, jam ${String(hour).padStart(2, "0")}:00`;

// The last gate before the request: mirrors country.CrowdSlot binding (day 0..6, hour 0..23, level
// 0..100, all integers), the 168 cap and the backend's duplicate-slot rejection.
export function validateSlots(slots: readonly CrowdSlot[]): SlotCheck {
  if (slots.length > CROWD_MAX_SLOTS) return { ok: false, message: `Maksimal ${CROWD_MAX_SLOTS} slot.` };
  const seen = new Set<string>();
  for (const s of slots) {
    const inRange = (v: number, min: number, max: number): boolean => Number.isInteger(v) && v >= min && v <= max;
    if (!inRange(s.day_of_week, 0, DAYS_IN_WEEK - 1) || !inRange(s.hour, 0, HOURS_IN_DAY - 1)) {
      return { ok: false, message: `Hari atau jam tidak valid (${s.day_of_week}, ${s.hour}).` };
    }
    if (!inRange(s.level, CROWD_LEVEL_MIN, CROWD_LEVEL_MAX)) {
      return { ok: false, message: `Level harus bilangan bulat ${CROWD_LEVEL_MIN} sampai ${CROWD_LEVEL_MAX} (${where(s.day_of_week, s.hour)}).` };
    }
    const key = `${s.day_of_week}:${s.hour}`;
    if (seen.has(key)) return { ok: false, message: `Slot duplikat: ${where(s.day_of_week, s.hour)}.` };
    seen.add(key);
  }
  return { ok: true, slots: [...slots] };
}

// Grid cells are text (index = day * 24 + hour). Blank cells are skipped; every filled cell must be
// digits only, which rejects "-1", "1.5", "1e2", "+5" and "abc" before they become numbers.
export function cellsToSlots(cells: readonly string[]): SlotCheck {
  const slots: CrowdSlot[] = [];
  for (let day = 0; day < DAYS_IN_WEEK; day += 1) {
    for (let hour = 0; hour < HOURS_IN_DAY; hour += 1) {
      const text = (cells[cellIndex(day, hour)] ?? "").trim();
      if (text === "") continue;
      if (!DIGITS.test(text) || Number(text) > CROWD_LEVEL_MAX) {
        return { ok: false, message: `Level "${text}" tidak valid (${where(day, hour)}): isi bilangan bulat ${CROWD_LEVEL_MIN} sampai ${CROWD_LEVEL_MAX}.` };
      }
      slots.push({ day_of_week: day, hour, level: Number(text) });
    }
  }
  return validateSlots(slots);
}
