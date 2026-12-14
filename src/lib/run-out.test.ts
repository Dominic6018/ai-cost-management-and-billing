import { describe, expect, it } from "vitest";
import { budgetRunOut, describeRunOut } from "./run-out";

// Mid-December, with a full week of history behind it.
const NOW = new Date("2026-12-15T12:00:00Z");
const LONG_AGO = new Date("2026-11-01T00:00:00Z");

const runOut = (
  monthSpentUsd: string,
  budgetUsd: string | null,
  paceUsd: string,
  earliestUsageAt: Date | null = LONG_AGO,
) => budgetRunOut({ monthSpentUsd, budgetUsd, paceUsd, earliestUsageAt }, NOW);

describe("budgetRunOut", () => {
  it("dates the day the budget runs out at the 7-day pace", () => {
    // $70 a week is $10 a day; $35 left of $100 lasts 3.5 days.
    const result = runOut("65", "100", "70");
    expect(result).toEqual({
      state: "runs_out",
      at: new Date("2026-12-19T00:00:00Z"),
      day: "2026-12-19",
    });
    expect(describeRunOut(result, "Monthly budget")).toBe(
      "Monthly budget runs out around Dec 19 at the 7-day pace",
    );
  });

  it("never dates it before the money runs out", () => {
    // $1 left at $7 a week is exactly one day; a micro-dollar less pace
    // rounds the time up, not down.
    expect(runOut("99", "100", "7")).toMatchObject({
      at: new Date("2026-12-16T12:00:00Z"),
    });
    const slower = runOut("99", "100", "6.999999");
    expect(
      slower.state === "runs_out" &&
        slower.at > new Date("2026-12-16T12:00:00Z"),
    ).toBe(true);
  });

  it("lasts the month when the pace doesn't reach it before the month ends", () => {
    // $1 a day for the 16.5 days left is $16.50, under the $50 left.
    expect(runOut("50", "100", "7")).toEqual({
      state: "lasts",
      lastDay: new Date("2026-12-31T00:00:00Z"),
    });
    expect(runOut("50", "100", "0").state).toBe("lasts");
    expect(describeRunOut(runOut("50", "100", "0"), "Usage limit (pro)")).toBe(
      "Usage limit (pro) lasts the month at the 7-day pace",
    );
  });

  it("is reached, not dated, once spend is at the budget", () => {
    expect(runOut("100", "100", "70")).toEqual({ state: "over" });
    expect(describeRunOut({ state: "over" }, "Monthly budget")).toBe(
      "Monthly budget reached",
    );
  });

  it("says when there's too little history for a pace", () => {
    const result = runOut("5", "100", "5", new Date("2026-12-12T09:00:00Z"));
    expect(result).toEqual({ state: "not_enough_data", historyDays: 3 });
    expect(describeRunOut(result, "Monthly budget")).toBe(
      "Monthly budget: not enough data yet (3 of 7 days of usage)",
    );
    expect(runOut("0", "100", "0", null)).toEqual({
      state: "not_enough_data",
      historyDays: 0,
    });
  });

  it("has nothing to run out of without a budget", () => {
    expect(runOut("5", null, "70")).toEqual({ state: "none" });
  });
});
