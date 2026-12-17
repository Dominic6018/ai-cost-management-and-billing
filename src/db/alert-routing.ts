import { asc, eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import {
  configuredChannels,
  type AlertConfig,
} from "@/lib/budget-notifications";
import {
  alertRecipients,
  DEFAULT_ORGANIZATION_ID,
  projects,
  users,
  type AlertChannel,
} from "./schema";

type Database = Pick<PgDatabase<PgQueryResultHKT>, "select">;

/** Where each organization's alerts go. */
export interface AlertRouting {
  /** Whether any organization's alerts go anywhere. */
  any: boolean;
  /** Each organization's alert recipients, by email. */
  recipients: ReadonlyMap<string, string[]>;
  /** The channels for an organization's alerts; none for an unknown one. */
  channels(organizationId: string | undefined): AlertChannel[];
  /** The configuration to deliver an organization's alerts with. */
  config(organizationId: string | undefined): AlertConfig;
  /** The organization a project belongs to. */
  organizationOf(projectId: string): string | undefined;
}

/**
 * Reads who gets which organization's alerts. The installation's own
 * webhook, Slack and email (BUDGET_ALERT_*) get the default organization's
 * alerts only. Every organization's alerts are also emailed, as one
 * message, to the accounts its admins chose, when the installation has a
 * mail server (see emailSender).
 */
export async function alertRouting(
  db: Database,
  config: AlertConfig,
): Promise<AlertRouting> {
  const installChannels = configuredChannels(config);
  const recipients = new Map<string, string[]>();
  if (config.sender) {
    const rows = await db
      .select({
        organizationId: alertRecipients.organizationId,
        email: users.email,
      })
      .from(alertRecipients)
      // The (user, organization) key: only accounts still in it.
      .innerJoin(users, eq(users.id, alertRecipients.userId))
      .orderBy(asc(users.email));
    for (const { organizationId, email } of rows) {
      recipients.set(organizationId, [
        ...(recipients.get(organizationId) ?? []),
        email,
      ]);
    }
  }
  const projectRows = await db
    .select({ id: projects.id, organizationId: projects.organizationId })
    .from(projects);
  const projectOrganization = new Map(
    projectRows.map((p) => [p.id, p.organizationId]),
  );

  return {
    any: installChannels.length > 0 || recipients.size > 0,
    recipients,
    channels(organizationId) {
      if (organizationId === undefined) return [];
      return [
        ...(organizationId === DEFAULT_ORGANIZATION_ID ? installChannels : []),
        ...(recipients.has(organizationId) ? (["team_email"] as const) : []),
      ];
    },
    config(organizationId) {
      const to = organizationId ? recipients.get(organizationId) : undefined;
      return {
        ...config,
        ...(config.sender && to && { teamEmail: { ...config.sender, to } }),
      };
    },
    organizationOf(projectId) {
      return projectOrganization.get(projectId);
    },
  };
}
