import { and, eq, inArray } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { alertRecipients, users } from "./schema";

type Database = Pick<
  PgDatabase<PgQueryResultHKT>,
  "select" | "insert" | "delete"
>;

/** At most this many accounts get an organization's alert emails. */
export const MAX_ALERT_RECIPIENTS = 50;

/** The accounts of an organization that get its alert emails. */
export async function listAlertRecipientIds(
  db: Pick<Database, "select">,
  organizationId: string,
): Promise<Set<string>> {
  const rows = await db
    .select({ userId: alertRecipients.userId })
    .from(alertRecipients)
    .where(eq(alertRecipients.organizationId, organizationId));
  return new Set(rows.map((row) => row.userId));
}

export type SetAlertRecipientsResult =
  | { ok: true; added: string[]; removed: string[] }
  | { ok: false; error: "not_in_organization" | "too_many_recipients" };

/**
 * Makes exactly these accounts the organization's alert recipients, and
 * says whose email was added and removed. Every account must be in the
 * organization; otherwise nothing changes. Run it in a transaction.
 */
export async function setAlertRecipients(
  db: Database,
  { organizationId, userIds }: { organizationId: string; userIds: string[] },
): Promise<SetAlertRecipientsResult> {
  const wanted = [...new Set(userIds)];
  if (wanted.length > MAX_ALERT_RECIPIENTS) {
    return { ok: false, error: "too_many_recipients" };
  }
  const accounts = await db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(eq(users.organizationId, organizationId));
  const emailOf = new Map(accounts.map((a) => [a.id, a.email]));
  if (wanted.some((id) => !emailOf.has(id))) {
    return { ok: false, error: "not_in_organization" };
  }

  const current = await listAlertRecipientIds(db, organizationId);
  const add = wanted.filter((id) => !current.has(id));
  const remove = [...current].filter((id) => !wanted.includes(id));
  if (remove.length > 0) {
    await db
      .delete(alertRecipients)
      .where(
        and(
          eq(alertRecipients.organizationId, organizationId),
          inArray(alertRecipients.userId, remove),
        ),
      );
  }
  if (add.length > 0) {
    await db
      .insert(alertRecipients)
      .values(add.map((userId) => ({ organizationId, userId })))
      .onConflictDoNothing();
  }
  const emails = (ids: string[]) =>
    ids.map((id) => emailOf.get(id) ?? id).sort();
  return { ok: true, added: emails(add), removed: emails(remove) };
}
