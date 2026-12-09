import { describe, expect, it } from "vitest";

import { CROWD_MAX_SLOTS } from "./constants";
import { cellIndex, cellsToSlots, emptyCells, validateSlots } from "./crowd";

const slot = (day_of_week: number, hour: number, level: number) => ({ day_of_week, hour, level });

describe("validateSlots", () => {
  it("accepts a normal set and the boundary values", () => {
    expect(validateSlots([slot(0, 0, 0), slot(6, 23, 100), slot(3, 12, 50)]).ok).toBe(true);
    expect(validateSlots([]).ok).toBe(true);
  });

  it.each([101, -1, 1.5, Number.NaN, 1e2 + 1])("rejects level %s", (level) => {
    expect(validateSlots([slot(1, 1, level)]).ok).toBe(false);
  });

  it.each([
    [7, 0],
    [-1, 0],
    [0, 24],
    [0, -1],
    [0.5, 0],
    [0, 1.5],
  ])("rejects day %s hour %s", (day, hour) => {
    expect(validateSlots([slot(day, hour, 10)]).ok).toBe(false);
  });

  it("rejects a duplicate (day, hour) slot even when the level differs", () => {
    const result = validateSlots([slot(2, 5, 10), slot(2, 5, 90)]);
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.message).toContain("duplikat");
  });

  it("rejects more than 168 slots and accepts exactly 168", () => {
    const full = Array.from({ length: CROWD_MAX_SLOTS }, (_, i) => slot(Math.floor(i / 24), i % 24, 10));
    expect(validateSlots(full).ok).toBe(true);
    expect(validateSlots([...full, slot(0, 0, 10)]).ok).toBe(false);
  });
});

describe("cellsToSlots", () => {
  it("is empty for an empty grid and ignores blank cells", () => {
    const cells = emptyCells();
    expect(cells).toHaveLength(CROWD_MAX_SLOTS);
    expect(cellsToSlots(cells)).toEqual({ ok: true, slots: [] });
    cells[cellIndex(0, 0)] = "  ";
    expect(cellsToSlots(cells)).toEqual({ ok: true, slots: [] });
  });

  it("sends only filled cells with day 0 = Sunday and the right hour", () => {
    const cells = emptyCells();
    cells[cellIndex(0, 9)] = "40";
    cells[cellIndex(6, 23)] = "100";
    cells[cellIndex(3, 0)] = "0";
    expect(cellsToSlots(cells)).toEqual({
      ok: true,
      slots: [slot(0, 9, 40), slot(3, 0, 0), slot(6, 23, 100)],
    });
  });

  it.each(["101", "-1", "1.5", "abc", "1e2", "0x10", "50%", "+5"])("rejects cell text %j", (text) => {
    const cells = emptyCells();
    cells[cellIndex(1, 1)] = text;
    const result = cellsToSlots(cells);
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.message).toContain("Senin");
  });

  it("never yields two slots for the same (day, hour)", () => {
    const cells = emptyCells().map(() => "50");
    const result = cellsToSlots(cells);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.slots).toHaveLength(CROWD_MAX_SLOTS);
    expect(new Set(result.slots.map((s) => `${s.day_of_week}:${s.hour}`)).size).toBe(CROWD_MAX_SLOTS);
  });
});
