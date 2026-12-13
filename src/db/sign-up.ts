import { timingSafeEqual } from "node:crypto";
import { and, eq, gt, lte, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import {
  generateSignUpCode,
  hashSignUpCode,
  MAX_SIGN_UP_ATTEMPTS,
  organizationSlug,
  SIGN_UP_CODE_TTL_MS,
} from "@/lib/sign-up";
import { normalizeEmail, type SessionUser } from "./auth";
import { createOrganization } from "./organizations";
import {
  auditLog,
  organizations,
  signUpRequests,
  users,
  type Organization,
} from "./schema";

/** Any Drizzle Postgres database or transaction. */
type Database = Pick<
  PgDatabase<PgQueryResultHKT>,
  "select" | "insert" | "update" | "delete"
>;

async function hasAccount(db: Pick<Database, "select">, email: string) {
  const [account] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email));
  return Boolean(account);
}

export type StartSignUpResult =
  | { status: "code"; code: string; expiresAt: Date }
  | { status: "existing_account" };

/**
 * Starts a sign-up, or starts it over with a new code: one pending sign-up
 * per email, so only the latest code works. When the email already has an
 * account nothing is stored, and the caller tells the owner instead.
 * `passwordHash` is hashed by the caller, for every request alike.
 */
export async function startSignUp(
  db: Database,
  input: { email: string; passwordHash: string; organizationName: string },
  now: Date = new Date(),
): Promise<StartSignUpResult> {
  const email = normalizeEmail(input.email);
  // Clear out abandoned sign-ups as new ones arrive, as rate limits do.
  await db.delete(signUpRequests).where(lte(signUpRequests.expiresAt, now));
  if (await hasAccount(db, email)) return { status: "existing_account" };

  const code = generateSignUpCode();
  const expiresAt = new Date(now.getTime() + SIGN_UP_CODE_TTL_MS);
  const values = {
    codeHash: hashSignUpCode(email, code),
    passwordHash: input.passwordHash,
    organizationName: input.organizationName,
    attempts: 0,
    expiresAt,
  };
  await db
    .insert(signUpRequests)
    .values({ email, ...values })
    .onConflictDoUpdate({ target: signUpRequests.email, set: values });
  return { status: "code", code, expiresAt };
}

/**
 * A new code for a pending sign-up, with its tries and time restored.
 * Null when there's none to resend, such as for an existing account.
 */
export async function resendSignUpCode(
  db: Pick<Database, "update">,
  email: string,
  now: Date = new Date(),
): Promise<{ code: string; expiresAt: Date } | null> {
  const normalized = normalizeEmail(email);
  const code = generateSignUpCode();
  const expiresAt = new Date(now.getTime() + SIGN_UP_CODE_TTL_MS);
  const [row] = await db
    .update(signUpRequests)
    .set({
      codeHash: hashSignUpCode(normalized, code),
      attempts: 0,
      expiresAt,
    })
    .where(eq(signUpRequests.email, normalized))
    .returning({ id: signUpRequests.id });
  return row ? { code, expiresAt } : null;
}

export type CompleteSignUpResult =
  | { ok: true; user: SessionUser; organization: Organization }
  | { ok: false; error: "invalid_code" | "email_taken" };

const sameHash = (a: string, b: string) =>
  a.length === b.length &&
  timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));

/**
 * Checks the code and, if it's right, creates the organization and its
 * first account, an admin, and records both in the new organization's
 * audit log. Run it in a transaction: the pending row is locked, so a code
 * sent twice at once creates one account. A wrong code counts against the
 * code's tries, and the last one deletes it.
 */
export async function completeSignUp(
  db: Database,
  { email, code }: { email: string; code: string },
  now: Date = new Date(),
): Promise<CompleteSignUpResult> {
  const normalized = normalizeEmail(email);
  const [pending] = await db
    .select()
    .from(signUpRequests)
    .where(
      and(
        eq(signUpRequests.email, normalized),
        gt(signUpRequests.expiresAt, now),
      ),
    )
    .for("update");
  if (!pending) return { ok: false, error: "invalid_code" };

  if (!sameHash(pending.codeHash, hashSignUpCode(normalized, code))) {
    if (pending.attempts + 1 >= MAX_SIGN_UP_ATTEMPTS) {
      await db.delete(signUpRequests).where(eq(signUpRequests.id, pending.id));
    } else {
      await db
        .update(signUpRequests)
        .set({ attempts: sql`${signUpRequests.attempts} + 1` })
        .where(eq(signUpRequests.id, pending.id));
    }
    return { ok: false, error: "invalid_code" };
  }

  await db.delete(signUpRequests).where(eq(signUpRequests.id, pending.id));

  // A random suffix makes a clash unlikely; try again rather than fail.
  let organization: Organization | undefined;
  for (let attempt = 0; attempt < 3 && !organization; attempt++) {
    const created = await createOrganization(db, {
      name: pending.organizationName,
      slug: organizationSlug(pending.organizationName),
    });
    if (created.ok) organization = created.organization;
  }
  if (!organization) throw new Error("Couldn't choose an organization slug");

  const [user] = await db
    .insert(users)
    .values({
      email: normalized,
      passwordHash: pending.passwordHash,
      role: "admin",
      organizationId: organization.id,
    })
    // Not an error, so it can't abort the transaction.
    .onConflictDoNothing({ target: users.email })
    .returning({
      id: users.id,
      email: users.email,
      role: users.role,
      organizationId: users.organizationId,
    });
  // Someone made an account for this email after the code was sent: don't
  // leave an organization behind with nobody in it.
  if (!user) {
    await db.delete(organizations).where(eq(organizations.id, organization.id));
    return { ok: false, error: "email_taken" };
  }

  const actor = {
    actorUserId: user.id,
    actorLabel: user.email,
    organizationId: organization.id,
  };
  await db.insert(auditLog).values([
    {
      ...actor,
      action: "organization.created",
      target: organization.slug,
      details: { name: organization.name, via: "sign-up" },
    },
    {
      ...actor,
      action: "account.created",
      target: user.email,
      details: { role: user.role, via: "sign-up" },
    },
  ]);
  return { ok: true, user, organization };
}
