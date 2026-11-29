import { describe, expect, it } from "vitest";
import { parseCustomerForm } from "./billing-customer-form";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};

describe("parseCustomerForm", () => {
  it("takes the customer ID, name and email, trimmed", () => {
    expect(
      parseCustomerForm(
        form({
          externalId: " cus_42 ",
          name: " Acme Inc. ",
          email: " billing@acme.example.com ",
        }),
      ),
    ).toEqual({
      ok: true,
      values: {
        externalId: "cus_42",
        name: "Acme Inc.",
        email: "billing@acme.example.com",
      },
    });
  });

  it("leaves the email out when it's empty", () => {
    const parsed = parseCustomerForm(
      form({ externalId: "cus_42", name: "Acme", email: "  " }),
    );
    expect(parsed).toMatchObject({ ok: true, values: { email: null } });
  });

  it("names each field that's wrong, keeping what was typed", () => {
    const parsed = parseCustomerForm(
      form({ externalId: "", name: "", email: "not-an-email" }),
    );
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(Object.keys(parsed.state.fieldErrors).sort()).toEqual([
      "email",
      "externalId",
      "name",
    ]);
    expect(parsed.state.values.email).toBe("not-an-email");
  });
});
