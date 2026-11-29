import { describe, expect, it } from "vitest";
import { finishedMonths, parseChargeMonth } from "./month-end";

const now = new Date("2026-01-15T12:00:00Z");

describe("month end", () => {
  it("offers the finished months, last month first, across a year end", () => {
    expect(finishedMonths(now)).toEqual(["2025-12", "2025-11", "2025-10"]);
  });

  it("charges only a finished month that's offered", () => {
    expect(parseChargeMonth("2025-12", now)).toEqual({
      ok: true,
      month: "2025-12-01",
    });
    for (const value of ["2026-01", "2025-09", "", null]) {
      expect(parseChargeMonth(value, now).ok).toBe(false);
    }
  });
});
