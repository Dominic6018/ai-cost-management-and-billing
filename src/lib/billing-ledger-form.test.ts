import { describe, expect, it } from "vitest";
import {
  parseAdjustmentForm,
  parseGrantForm,
  parseReason,
} from "./billing-ledger-form";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};

describe("parseAdjustmentForm", () => {
  it("takes a charge or a credit, exactly, with its reason and key", () => {
    expect(
      parseAdjustmentForm(
        form({ amount: "250", reason: " Onboarding ", entryKey: "k-1" }),
      ),
    ).toEqual({
      ok: true,
      values: {
        amountMicros: 250_000_000n,
        description: "Onboarding",
        entryKey: "k-1",
      },
    });
    expect(
      parseAdjustmentForm(
        form({ amount: "-25.5", reason: "Goodwill", entryKey: "k-2" }),
      ),
    ).toMatchObject({ ok: true, values: { amountMicros: -25_500_000n } });
  });

  it("refuses no amount, zero or no reason", () => {
    const parsed = parseAdjustmentForm(
      form({ amount: "0", reason: "", entryKey: "k" }),
    );
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(Object.keys(parsed.state.fieldErrors).sort()).toEqual([
      "amount",
      "reason",
    ]);
  });

  it("asks for a reload without its key", () => {
    const parsed = parseAdjustmentForm(form({ amount: "1", reason: "x" }));
    expect(parsed).toMatchObject({
      ok: false,
      state: { formError: "Reload the page and try again" },
    });
  });
});

describe("parseGrantForm", () => {
  it("takes a positive amount, a reason and an optional expiry", () => {
    expect(
      parseGrantForm(
        form({
          amount: "20",
          reason: "Prepaid",
          expires: "2027-06-30",
          grantKey: "g-1",
        }),
      ),
    ).toEqual({
      ok: true,
      values: {
        amountMicros: 20_000_000n,
        description: "Prepaid",
        // Usable through the whole of the last day.
        expiresAt: new Date("2027-07-01T00:00:00Z"),
        grantKey: "g-1",
      },
    });
    expect(
      parseGrantForm(
        form({ amount: "5", reason: "Trial", expires: "", grantKey: "g-2" }),
      ),
    ).toMatchObject({ ok: true, values: { expiresAt: null } });
  });

  it("refuses a negative amount and a malformed date", () => {
    const parsed = parseGrantForm(
      form({ amount: "-5", reason: "x", expires: "30/06/2027", grantKey: "g" }),
    );
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.state.fieldErrors.amount).toBe("Credit is a positive amount");
    expect(parsed.state.fieldErrors.expires).toMatch(/YYYY-MM-DD/);
  });
});

describe("parseReason", () => {
  it("requires one", () => {
    expect(parseReason(form({ reason: " Charged twice " }))).toEqual({
      ok: true,
      reason: "Charged twice",
    });
    expect(parseReason(form({ reason: "" })).ok).toBe(false);
  });
});
