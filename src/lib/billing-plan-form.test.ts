import { describe, expect, it } from "vitest";
import {
  parsePlanChange,
  parsePlanForm,
  planChangeMonths,
} from "./billing-plan-form";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};

describe("parsePlanForm", () => {
  it("takes a plan's terms, exactly", () => {
    expect(
      parsePlanForm(
        form({
          slug: "pro",
          name: "Pro",
          fee: "49",
          included: "20.5",
          multiplier: "1.25",
          usageLimit: "",
        }),
      ),
    ).toEqual({
      ok: true,
      values: {
        slug: "pro",
        name: "Pro",
        monthlyFeeMicros: 49_000_000n,
        includedUsageMicros: 20_500_000n,
        usageMultiplier: "1.2500",
        monthlyUsageLimitMicros: null,
      },
    });
  });

  it("takes a usage limit when one is given", () => {
    const parsed = parsePlanForm(
      form({
        slug: "team",
        name: "Team",
        fee: "199",
        included: "0",
        multiplier: "1",
        usageLimit: "500",
      }),
    );
    expect(parsed).toMatchObject({
      ok: true,
      values: { monthlyUsageLimitMicros: 500_000_000n },
    });
  });

  it("names each field that's wrong, keeping what was typed", () => {
    const parsed = parsePlanForm(
      form({
        slug: "Not A Slug",
        name: "",
        fee: "-1",
        included: "x",
        multiplier: "1.23456",
        usageLimit: "abc",
      }),
    );
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(Object.keys(parsed.state.fieldErrors).sort()).toEqual([
      "fee",
      "included",
      "multiplier",
      "name",
      "slug",
      "usageLimit",
    ]);
    expect(parsed.state.values.multiplier).toBe("1.23456");
  });
});

describe("plan changes", () => {
  const now = new Date("2026-11-30T12:00:00Z");

  it("start this month or one of the next three", () => {
    expect(planChangeMonths(now)).toEqual([
      "2026-11",
      "2026-12",
      "2027-01",
      "2027-02",
    ]);
  });

  it("take a plan or none, from an offered month", () => {
    expect(
      parsePlanChange(form({ plan: "pro", from: "2026-12" }), now),
    ).toEqual({
      ok: true,
      values: { planSlug: "pro", from: "2026-12-01" },
    });
    expect(parsePlanChange(form({ plan: "", from: "2026-11" }), now)).toEqual({
      ok: true,
      values: { planSlug: null, from: "2026-11-01" },
    });
  });

  it("refuse a past month or a malformed plan", () => {
    expect(
      parsePlanChange(form({ plan: "pro", from: "2026-10" }), now).ok,
    ).toBe(false);
    expect(
      parsePlanChange(form({ plan: "Not A Slug", from: "2026-11" }), now).ok,
    ).toBe(false);
  });
});
