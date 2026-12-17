import "dotenv/config";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, describe, expect, it, vi } from "vitest";
import type { AlertConfig } from "@/lib/budget-notifications";
import type { SendEmail } from "@/lib/email";
import { parseEnv } from "@/lib/env";
import { listAlertRecipientIds, setAlertRecipients } from "./alert-recipients";
import { runBudgetAlerts, runSpendSignalAlerts } from "./budget-notifications";
import { runCircuitAlerts } from "./circuit-alerts";
import { setUserOrganization } from "./organizations";
import {
  alertRecipients,
  budgetNotifications,
  circuitBreakers,
  DEFAULT_ORGANIZATION_ID,
  organizations,
  projects,
  usageEvents,
  users,
} from "./schema";

// Runs against the database in DATABASE_URL after `npm run db:migrate`.
const client = postgres(parseEnv().DATABASE_URL, {
  max: 1,
  onnotice: () => {},
});
const db = drizzle(client);

const organizationIds: string[] = [];
const projectIds: string[] = [];
const userIds: string[] = [];

afterAll(async () => {
  // Projects (and their usage, notifications and breakers) don't cascade
  // from organizations; accounts take their alert recipients with them.
  if (projectIds.length > 0) {
    await db.delete(projects).where(inArray(projects.id, projectIds));
  }
  if (userIds.length > 0) {
    await db.delete(users).where(inArray(users.id, userIds));
  }
  if (organizationIds.length > 0) {
    await db
      .delete(organizations)
      .where(inArray(organizations.id, organizationIds));
  }
  await client.end();
});

// The installation's own destinations, and a mail server for recipients.
const config: AlertConfig = {
  webhook: { url: "https://hooks.example.com/install" },
  sender: { smtpUrl: "smtp://mail.example.com", from: "alerts@example.com" },
};

const okFetch = () => vi.fn<typeof fetch>(async () => new Response("ok"));
const okEmail = () => vi.fn<SendEmail>(async () => ({ rejected: [] }));

async function organization() {
  const [row] = await db
    .insert(organizations)
    .values({ name: "Routing test", slug: `it-${randomUUID()}` })
    .returning();
  organizationIds.push(row.id);
  return row.id;
}

async function account(organizationId: string) {
  const [row] = await db
    .insert(users)
    .values({
      organizationId,
      email: `routing-${randomUUID()}@example.com`,
      passwordHash: "unused",
    })
    .returning({ id: users.id, email: users.email });
  userIds.push(row.id);
  return row;
}

/** A project over 80% of its $100 budget in `month`, years ahead. */
async function projectAt80(organizationId: string, month: string) {
  const [project] = await db
    .insert(projects)
    .values({
      organizationId,
      name: "Routing app",
      slug: `it-${randomUUID()}`,
      monthlyBudgetUsd: "100.00",
    })
    .returning({ id: projects.id });
  projectIds.push(project.id);
  await db.insert(usageEvents).values({
    projectId: project.id,
    provider: "openai",
    model: "routing-test",
    costUsd: "85.000000",
    occurredAt: new Date(`${month}-02T00:00:00Z`),
  });
  return project.id;
}

/** Whether a webhook call mentioned this project. */
const posted = (fetch: ReturnType<typeof okFetch>, projectId: string) =>
  fetch.mock.calls.some(([, init]) => String(init?.body).includes(projectId));

describe("alert routing", () => {
  it("sends another organization's budget alert to its recipients, not the installation's webhook", async () => {
    const org = await organization();
    const recipient = await account(org);
    await account(org); // Not chosen: gets nothing.
    await db
      .insert(alertRecipients)
      .values({ organizationId: org, userId: recipient.id });
    const projectId = await projectAt80(org, "2035-01");
    const now = new Date("2035-01-15T12:00:00Z");

    const fetch = okFetch();
    const sendEmail = okEmail();
    const results = await runBudgetAlerts(db, {
      config,
      now,
      fetch,
      sendEmail,
    });
    expect(
      results
        .filter((r) => r.alert.project.id === projectId)
        .map((r) => [r.channel, r.outcome]),
    ).toEqual([["team_email", "sent"]]);
    expect(posted(fetch, projectId)).toBe(false);
    expect(sendEmail).toHaveBeenCalledWith(
      { ...config.sender, to: [recipient.email] },
      expect.objectContaining({
        subject: "Routing app: 85.0% of budget used for 2035-01",
      }),
    );
    expect(
      await db
        .select({ channel: budgetNotifications.channel })
        .from(budgetNotifications)
        .where(eq(budgetNotifications.projectId, projectId)),
    ).toEqual([{ channel: "team_email" }]);

    // Once only.
    const again = okEmail();
    await runBudgetAlerts(db, { config, now, fetch, sendEmail: again });
    expect(again).not.toHaveBeenCalled();
  });

  it("sends another organization's alerts nowhere when it has no recipients", async () => {
    const org = await organization();
    const projectId = await projectAt80(org, "2035-02");
    const fetch = okFetch();
    const results = await runBudgetAlerts(db, {
      config,
      now: new Date("2035-02-15T12:00:00Z"),
      fetch,
      sendEmail: okEmail(),
    });
    expect(results.filter((r) => r.alert.project.id === projectId)).toEqual([]);
    expect(posted(fetch, projectId)).toBe(false);
  });

  it("sends the default organization's alerts to the installation's channels and its recipients", async () => {
    const recipient = await account(DEFAULT_ORGANIZATION_ID);
    await db.insert(alertRecipients).values({
      organizationId: DEFAULT_ORGANIZATION_ID,
      userId: recipient.id,
    });
    try {
      const projectId = await projectAt80(DEFAULT_ORGANIZATION_ID, "2035-03");
      const fetch = okFetch();
      const sendEmail = okEmail();
      const results = await runBudgetAlerts(db, {
        config,
        now: new Date("2035-03-15T12:00:00Z"),
        fetch,
        sendEmail,
      });
      expect(
        results
          .filter((r) => r.alert.project.id === projectId)
          .map((r) => [r.channel, r.outcome]),
      ).toEqual([
        ["webhook", "sent"],
        ["team_email", "sent"],
      ]);
      expect(posted(fetch, projectId)).toBe(true);
      expect(sendEmail.mock.calls[0][0].to).toContain(recipient.email);
    } finally {
      // Other tests' default-organization alerts must not gain a recipient.
      await db.delete(users).where(eq(users.id, recipient.id));
    }
  });

  it("emails recipients nothing without a mail server", async () => {
    const org = await organization();
    const recipient = await account(org);
    await db
      .insert(alertRecipients)
      .values({ organizationId: org, userId: recipient.id });
    const projectId = await projectAt80(org, "2035-04");
    const results = await runBudgetAlerts(db, {
      config: { webhook: config.webhook },
      now: new Date("2035-04-15T12:00:00Z"),
      fetch: okFetch(),
    });
    expect(results.filter((r) => r.alert.project.id === projectId)).toEqual([]);
  });

  it("sends another organization's forecast to its recipients", async () => {
    const org = await organization();
    const recipient = await account(org);
    await db
      .insert(alertRecipients)
      .values({ organizationId: org, userId: recipient.id });
    // $50 early in the month and $21 in the pace window: $120.50 projected.
    const [project] = await db
      .insert(projects)
      .values({
        organizationId: org,
        name: "Forecast app",
        slug: `it-${randomUUID()}`,
        monthlyBudgetUsd: "100.00",
      })
      .returning({ id: projects.id });
    projectIds.push(project.id);
    await db.insert(usageEvents).values(
      [
        ["50.000000", "2035-05-02T00:00:00Z"],
        ["21.000000", "2035-05-10T00:00:00Z"],
      ].map(([costUsd, at]) => ({
        projectId: project.id,
        provider: "openai" as const,
        model: "routing-test",
        costUsd,
        occurredAt: new Date(at),
      })),
    );
    const fetch = okFetch();
    const sendEmail = okEmail();
    const results = await runSpendSignalAlerts(db, {
      config,
      now: new Date("2035-05-15T12:00:00Z"),
      fetch,
      sendEmail,
    });
    expect(
      results
        .filter((r) => r.alert.project.id === project.id)
        .map((r) => [r.alert.kind, r.channel, r.outcome]),
    ).toEqual([["forecast", "team_email", "sent"]]);
    expect(posted(fetch, project.id)).toBe(false);
    expect(sendEmail.mock.calls[0][0].to).toEqual([recipient.email]);
  });

  it("sends another organization's opened breaker to its recipients", async () => {
    const org = await organization();
    const recipient = await account(org);
    await db
      .insert(alertRecipients)
      .values({ organizationId: org, userId: recipient.id });
    const [project] = await db
      .insert(projects)
      .values({
        organizationId: org,
        name: "Breaker app",
        slug: `it-${randomUUID()}`,
      })
      .returning({ id: projects.id });
    projectIds.push(project.id);
    const now = new Date();
    await db.insert(circuitBreakers).values({
      projectId: project.id,
      scope: "project",
      scopeKey: "",
      state: "open",
      mode: "enforce",
      reasons: ["window_spend"],
      evidence: {},
      openedAt: now,
      retryAt: new Date(now.getTime() + 60_000),
    });
    const fetch = okFetch();
    const sendEmail = okEmail();
    const results = await runCircuitAlerts(db, {
      config,
      now,
      fetch,
      sendEmail,
    });
    expect(
      results
        .filter((r) => r.alert.project.id === project.id)
        .map((r) => [r.channel, r.outcome]),
    ).toEqual([["team_email", "sent"]]);
    expect(posted(fetch, project.id)).toBe(false);
    expect(sendEmail.mock.calls[0][0].to).toEqual([recipient.email]);
  });
});

describe("alert recipients", () => {
  it("can only be accounts in the organization", async () => {
    const org = await organization();
    const other = await organization();
    const mine = await account(org);
    const theirs = await account(other);

    expect(
      await setAlertRecipients(db, {
        organizationId: org,
        userIds: [mine.id, theirs.id],
      }),
    ).toEqual({ ok: false, error: "not_in_organization" });
    expect(
      await setAlertRecipients(db, {
        organizationId: org,
        userIds: ["not-a-uuid"],
      }),
    ).toEqual({ ok: false, error: "not_in_organization" });
    expect(await listAlertRecipientIds(db, org)).toEqual(new Set());

    // The database refuses it too.
    await expect(
      db
        .insert(alertRecipients)
        .values({ organizationId: org, userId: theirs.id }),
    ).rejects.toThrow();
  });

  it("says whose email was added and removed", async () => {
    const org = await organization();
    const a = await account(org);
    const b = await account(org);
    expect(
      await setAlertRecipients(db, { organizationId: org, userIds: [a.id] }),
    ).toEqual({ ok: true, added: [a.email], removed: [] });
    expect(
      await setAlertRecipients(db, {
        organizationId: org,
        userIds: [b.id, b.id],
      }),
    ).toEqual({ ok: true, added: [b.email], removed: [a.email] });
    expect(await listAlertRecipientIds(db, org)).toEqual(new Set([b.id]));
  });

  it("are removed when the account moves to another organization or is deleted", async () => {
    const org = await organization();
    const [target] = await db
      .select({ id: organizations.id, slug: organizations.slug })
      .from(organizations)
      .where(eq(organizations.id, await organization()));
    const moving = await account(org);
    const leaving = await account(org);
    await setAlertRecipients(db, {
      organizationId: org,
      userIds: [moving.id, leaving.id],
    });

    const moved = await setUserOrganization(db, {
      email: moving.email,
      organization: target,
    });
    expect(moved.ok).toBe(true);
    await db.delete(users).where(eq(users.id, leaving.id));
    expect(await listAlertRecipientIds(db, org)).toEqual(new Set());
    expect(await listAlertRecipientIds(db, target.id)).toEqual(new Set());
  });
});
