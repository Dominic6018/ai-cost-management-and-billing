import "dotenv/config";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, describe, expect, it, vi } from "vitest";
import { parseEnv } from "@/lib/env";
import { COMMAND_LINE, type AuditActor } from "./audit";
import { createBillingCustomer } from "./billing";
import { changePlan, createBillingPlan } from "./billing-plans";
import { runMonthlyCharges } from "./scheduled-charges";
import { auditLog, billingLedgerEntries, organizations } from "./schema";

// One customer's charge throws, as a database error would; the others are
// charged for real.
vi.mock("./billing-charges", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./billing-charges")>();
  return {
    ...actual,
    chargeMonth: vi.fn(
      async (...args: Parameters<typeof actual.chargeMonth>) => {
        if (args[2].externalId === "cus_broken") {
          throw new Error("connection reset");
        }
        return actual.chargeMonth(...args);
      },
    ),
  };
});

// Runs against the database in DATABASE_URL after `npm run db:migrate`.
const client = postgres(parseEnv().DATABASE_URL, {
  max: 1,
  onnotice: () => {},
});
const db = drizzle(client);
const organizationIds: string[] = [];

afterAll(async () => {
  if (organizationIds.length > 0) {
    await db
      .delete(auditLog)
      .where(inArray(auditLog.organizationId, organizationIds));
    await db
      .delete(organizations)
      .where(inArray(organizations.id, organizationIds));
  }
  await client.end();
});

describe("the scheduled monthly charges, when one customer fails", () => {
  it("charges the others and reports the failure", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const [organization] = await db
      .insert(organizations)
      .values({ name: "Scheduled failures", slug: `it-${randomUUID()}` })
      .returning();
    organizationIds.push(organization.id);
    const actor: AuditActor = {
      ...COMMAND_LINE,
      organizationId: organization.id,
    };
    const scope = { organizationId: organization.id };
    const plan = await createBillingPlan(db, actor, {
      ...scope,
      slug: "basic",
      name: "Basic",
      monthlyFeeMicros: 19_000_000n,
      includedUsageMicros: 0n,
      usageMultiplier: "1.0000",
    });
    if (!plan.ok) throw new Error("setup failed");
    const customers = [];
    // "cus_broken" comes first, so a run that stopped there would charge
    // nobody after it.
    for (const externalId of ["cus_broken", "cus_fine"]) {
      const created = await createBillingCustomer(db, actor, {
        ...scope,
        externalId,
        name: externalId,
      });
      if (!created.ok) throw new Error("setup failed");
      await changePlan(
        db,
        actor,
        created.customer,
        plan.plan,
        "2027-01-01",
        new Date("2027-01-15T12:00:00Z"),
      );
      customers.push(created.customer);
    }

    const summary = await runMonthlyCharges(
      db,
      new Date("2027-03-02T03:00:00Z"),
    );
    expect(summary.failed).toEqual([
      {
        organizationId: organization.id,
        customerId: "cus_broken",
        error: "connection reset",
      },
    ]);
    const charged = await db
      .select({ customerId: billingLedgerEntries.customerId })
      .from(billingLedgerEntries)
      .where(eq(billingLedgerEntries.organizationId, organization.id));
    expect(charged).toEqual([{ customerId: customers[1].id }]);
  });
});
