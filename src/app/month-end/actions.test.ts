import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_ORGANIZATION_ID, type UserRole } from "@/db/schema";

// The signed-in account, as requirePermission would find it. The mock
// keeps the real rule: it refuses with the same redirect when `can` does.
const session = vi.hoisted(() => ({
  user: null as null | { role: UserRole; organizationId: string },
}));

vi.mock("@/lib/auth", async () => {
  const { can } = await import("@/lib/roles");
  return {
    requirePermission: vi.fn(async (permission: Parameters<typeof can>[1]) => {
      if (!session.user || !can(session.user, permission)) {
        throw new Error("NEXT_REDIRECT /no-access");
      }
      return { ...session.user, id: "u1", email: "admin@example.com" };
    }),
  };
});
vi.mock("@/db", () => ({ db: {} }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/db/billing-stripe", () => ({
  customersWithOpenEntries: vi.fn(async () => []),
  invoiceOpenEntries: vi.fn(),
}));
vi.mock("@/lib/stripe", async (original) => {
  const real = await original<typeof import("@/lib/stripe")>();
  return {
    ...real,
    parseStripeConfig: vi.fn(real.parseStripeConfig),
    createStripeClient: vi.fn(real.createStripeClient),
  };
});

const { createInvoicesAction } = await import("./actions");
const stripe = await import("@/lib/stripe");
const billingStripe = await import("@/db/billing-stripe");

describe("createInvoicesAction", () => {
  const fetchSpy = vi.fn(async () => new Response("{}", { status: 500 }));

  beforeEach(() => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_abc123");
    vi.stubGlobal("fetch", fetchSpy);
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("refuses another organization's admin before Stripe is touched", async () => {
    session.user = {
      role: "admin",
      organizationId: "4f0c6c5e-2f7a-4b8e-9d1a-3c5e7f9a1b2c",
    };
    await expect(createInvoicesAction()).rejects.toThrow("NEXT_REDIRECT");
    expect(stripe.parseStripeConfig).not.toHaveBeenCalled();
    expect(stripe.createStripeClient).not.toHaveBeenCalled();
    expect(billingStripe.customersWithOpenEntries).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("refuses a member of the default organization", async () => {
    session.user = { role: "member", organizationId: DEFAULT_ORGANIZATION_ID };
    await expect(createInvoicesAction()).rejects.toThrow("NEXT_REDIRECT");
    expect(stripe.createStripeClient).not.toHaveBeenCalled();
  });

  it("works as before for the default organization's admin", async () => {
    session.user = { role: "admin", organizationId: DEFAULT_ORGANIZATION_ID };
    await expect(createInvoicesAction()).resolves.toEqual({
      summary: "Nothing to invoice: every entry is on an invoice.",
      rows: [],
    });
    expect(stripe.createStripeClient).toHaveBeenCalledTimes(1);
    expect(billingStripe.customersWithOpenEntries).toHaveBeenCalledWith(
      {},
      { organizationId: DEFAULT_ORGANIZATION_ID },
      "test",
    );
  });
});
