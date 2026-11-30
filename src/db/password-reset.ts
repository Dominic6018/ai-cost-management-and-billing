import { and, eq, gt, isNull, ne } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import {
  generateResetToken,
  hashResetToken,
  isWellFormedResetToken,
} from "@/lib/password-reset";
import { isUuid } from "@/lib/ids";
import { RATE_LIMITS, rateLimitKey } from "@/lib/rate-limit";
import { normalizeEmail, type SessionUser } from "./auth";
import { clearRateLimit } from "./rate-limits";
import { passwordResetLinks, sessions, users } from "./schema";

/** Any Drizzle Postgres database, so the app, CLI and tests can pass theirs. */
type Database = Pick<
  PgDatabase<PgQueryResultHKT>,
  "select" | "insert" | "update" | "delete"
>;

/** The account an email signs in, if any. */
export async function findAccountByEmail(
  db: Pick<Database, "select">,
  email: string,
): Promise<SessionUser | undefined> {
  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      role: users.role,
      organizationId: users.organizationId,
    })
    .from(users)
    .where(eq(users.email, normalizeEmail(email)));
  return user;
}

/** An account of the organization, so admins reach only their own. */
export async function findOrganizationAccount(
  db: Pick<Database, "select">,
  { organizationId, userId }: { organizationId: string; userId: string },
): Promise<SessionUser | undefined> {
  if (!isUuid(userId)) return undefined;
  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      role: users.role,
      organizationId: users.organizationId,
    })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.organizationId, organizationId)));
  return user;
}

/**
 * A new reset link for an account, replacing any of theirs not yet used,
 * so only the latest works. Returns the token: its only copy.
 */
export async function createResetLink(
  db: Pick<Database, "insert" | "delete">,
  input: { userId: string; createdBy: string; ttlMs: number },
  now: Date = new Date(),
): Promise<{ token: string; expiresAt: Date }> {
  await db
    .delete(passwordResetLinks)
    .where(
      and(
        eq(passwordResetLinks.userId, input.userId),
        isNull(passwordResetLinks.usedAt),
      ),
    );
  const { token, hash } = generateResetToken();
  const expiresAt = new Date(now.getTime() + input.ttlMs);
  await db.insert(passwordResetLinks).values({
    userId: input.userId,
    tokenHash: hash,
    createdByLabel: input.createdBy,
    expiresAt,
  });
  return { token, expiresAt };
}

const usable = (token: string, now: Date) =>
  and(
    eq(passwordResetLinks.tokenHash, hashResetToken(token)),
    isNull(passwordResetLinks.usedAt),
    gt(passwordResetLinks.expiresAt, now),
  );

/** The account a reset link is for, if it's unused and unexpired. */
export async function findUsableResetLink(
  db: Pick<Database, "select">,
  token: string,
  now: Date = new Date(),
): Promise<SessionUser | null> {
  if (!isWellFormedResetToken(token)) return null;
  const [row] = await db
    .select({
      id: users.id,
      email: users.email,
      role: users.role,
      organizationId: users.organizationId,
    })
    .from(passwordResetLinks)
    .innerJoin(users, eq(users.id, passwordResetLinks.userId))
    .where(usable(token, now));
  return row ?? null;
}

export type RedeemResetLinkResult =
  { ok: true; user: SessionUser; signedOut: number } | { ok: false };

/**
 * Sets the account's new password, signs it out everywhere, lifts any
 * sign-in lockout, and uses the link up, with every other link of theirs.
 * Run it in a transaction: the link row is locked, so a link sent twice at
 * once sets the password once. `passwordHash` is hashed by the caller,
 * outside the transaction.
 */
export async function redeemResetLink(
  db: Database,
  { token, passwordHash }: { token: string; passwordHash: string },
  now: Date = new Date(),
): Promise<RedeemResetLinkResult> {
  if (!isWellFormedResetToken(token)) return { ok: false };
  const [link] = await db
    .select({ id: passwordResetLinks.id, userId: passwordResetLinks.userId })
    .from(passwordResetLinks)
    .where(usable(token, now))
    .for("update");
  if (!link) return { ok: false };

  const [user] = await db
    .update(users)
    .set({ passwordHash })
    .where(eq(users.id, link.userId))
    .returning({
      id: users.id,
      email: users.email,
      role: users.role,
      organizationId: users.organizationId,
    });
  if (!user) return { ok: false };

  const signedOut = await db
    .delete(sessions)
    .where(eq(sessions.userId, user.id))
    .returning({ id: sessions.id });
  await clearRateLimit(db, rateLimitKey(RATE_LIMITS.signInEmail, user.email));
  await db
    .update(passwordResetLinks)
    .set({ usedAt: now })
    .where(eq(passwordResetLinks.id, link.id));
  // Any other link of theirs would set the password again: none should.
  await db
    .delete(passwordResetLinks)
    .where(
      and(
        eq(passwordResetLinks.userId, user.id),
        ne(passwordResetLinks.id, link.id),
      ),
    );
  return { ok: true, user, signedOut: signedOut.length };
}
