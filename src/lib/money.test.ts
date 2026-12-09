import { describe, expect, it } from "vitest";

import { addMoney, formatMoney, groupByCurrency, sumByCurrency } from "./money";

describe("addMoney", () => {
  it("keeps every digit of huge values", () => {
    expect(addMoney("1000000000000.50", "0.25")).toBe("1000000000000.75");
    expect(addMoney("123456789012345678901234567890.10", "0.20")).toBe("123456789012345678901234567890.3");
  });
  it("rejects anything that is not a plain decimal string", () => {
    for (const bad of ["0x10", "1e3", "NaN", "Infinity", "", "abc", "1,5"]) {
      expect(() => addMoney(bad, "1"), bad).toThrow(/tidak valid/);
      expect(() => addMoney("1", bad), bad).toThrow(/tidak valid/);
    }
  });
  it("adds zeros without noise and avoids float drift", () => {
    expect(addMoney("0", "0")).toBe("0");
    expect(addMoney("0.1", "0.2")).toBe("0.3");
  });
});

describe("formatMoney", () => {
  it("IDR/VND/JPY/KRW have no decimals, grouped with dots", () => {
    expect(formatMoney("1500000", "IDR")).toBe("Rp 1.500.000");
    expect(formatMoney("1500000.00", "IDR")).toBe("Rp 1.500.000");
    expect(formatMoney("25000", "VND")).toBe("VND 25.000");
    expect(formatMoney("100", "JPY")).toBe("JPY 100");
    expect(formatMoney("100", "KRW")).toBe("KRW 100");
  });
  it("other currencies get two decimals with a comma", () => {
    expect(formatMoney("12.5", "USD")).toBe("USD 12,50");
    expect(formatMoney("12", "EUR")).toBe("EUR 12,00");
  });
  it("shows every digit of a huge amount", () => {
    expect(formatMoney("1000000000000.50", "USD")).toBe("USD 1.000.000.000.000,50");
    expect(formatMoney("123456789012345678901234567890.25", "USD")).toBe(
      "USD 123.456.789.012.345.678.901.234.567.890,25",
    );
  });
  it("puts the minus sign first", () => {
    expect(formatMoney("-1500", "IDR")).toBe("-Rp 1.500");
  });
  it("never prints a minus sign for zero", () => {
    expect(formatMoney("-0", "IDR")).toBe("Rp 0");
    expect(formatMoney("-0.004", "USD")).toBe("USD 0,00");
    expect(formatMoney("-0.00", "USD")).toBe("USD 0,00");
    expect(formatMoney("-0.5", "USD")).toBe("-USD 0,50");
  });
  it("never throws on a malformed amount", () => {
    expect(formatMoney("abc", "USD")).toBe("USD abc");
  });
});

describe("groupByCurrency / sumByCurrency", () => {
  const rows = [
    { id: 1, currency: "IDR", amount: "1000000.00" },
    { id: 2, currency: "USD", amount: "10.50" },
    { id: 3, currency: "IDR", amount: "500000.50" },
  ];

  it("splits by currency and keeps first-appearance order", () => {
    const grouped = groupByCurrency(rows);
    expect(Object.keys(grouped)).toEqual(["IDR", "USD"]);
    expect(grouped.IDR?.map((r) => r.id)).toEqual([1, 3]);
    expect(grouped.USD?.map((r) => r.id)).toEqual([2]);
  });

  it("sums per currency only, never across", () => {
    const sums = sumByCurrency(rows, (r) => r.amount);
    expect(sums).toEqual({ IDR: "1500000.5", USD: "10.5" });
    expect(Object.keys(sums)).toEqual(["IDR", "USD"]);
  });

  it("is safe for currencies named like Object.prototype members", () => {
    const hostile = [
      { currency: "__proto__", amount: "1" },
      { currency: "constructor", amount: "2" },
      { currency: "__proto__", amount: "3" },
    ];
    const grouped = groupByCurrency(hostile);
    expect(Object.keys(grouped)).toEqual(["__proto__", "constructor"]);
    expect(Object.getPrototypeOf(grouped)).toBe(Object.prototype);
    expect(Object.getOwnPropertyDescriptor(grouped, "__proto__")?.value).toHaveLength(2);
    const sums = sumByCurrency(hostile, (r) => r.amount);
    expect(Object.keys(sums)).toEqual(["__proto__", "constructor"]);
    expect(Object.getOwnPropertyDescriptor(sums, "__proto__")?.value).toBe("4");
    expect(Object.getOwnPropertyDescriptor(sums, "constructor")?.value).toBe("2");
  });

  it("returns an empty record for no rows", () => {
    expect(sumByCurrency([], () => "0")).toEqual({});
    expect(groupByCurrency([])).toEqual({});
  });
});
