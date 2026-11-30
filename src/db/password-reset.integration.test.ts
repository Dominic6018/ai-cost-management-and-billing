import "dotenv/config";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env";
import { ADMIN_RESET_TTL_MS } from "@/lib/password-reset";
import { hashPassword } from "@/lib/passwords";
import { RATE_LIMITS, rateLimitKey } from "@/lib/rate-limit";
import { createSession, createUser, verifyCredentials } from "./auth";
import {
  createResetLink,
  findAccountByEmail,
  findOrganizationAccount,
  findUsableResetLink,
  redeemResetLink,
} from "./password-reset";
import { hitRateLimit } from "./rate-limits";
import { organizations, passwordResetLinks, sessions, users } from "./schema";

// Runs against the database in DATABASE_URL after `npm run db:migrate`.
// Two connections, so the concurrent case really runs concurrently.
const client = postgres(parseEnv().DATABASE_URL, {
  max: 2,
  onnotice: () => {},
});
const db = drizzle(client);

const run = randomUUID().slice(0, 8);
const oldPassword = "the old long password";
const organizationIds: string[] = [];
let ours: string;
let theirs: string;

const emailFor = (name: string) => `reset-${name}-${run}@example.com`;

async function organization(label: string) {
  const [created] = await db
    .insert(organizations)
    .values({ name: `Reset ${label} ${run}`, slug: `it-rst-${label}-${run}` })
    .returning();
  organizationIds.push(created.id);
  return created.id;
}

async function account(name: string, organizationId = ours) {
  const created = await createUser(db, {
    email: emailFor(name),
    password: oldPassword,
    role: "member",
    organizationId,
  });
  if (!created.ok) throw new Error(`expected an account for ${name}`);
  return created.user;
}

const link = (userId: string, now?: Date) =>
  createResetLink(
    db,
    { userId, createdBy: "admin@example.com", ttlMs: ADMIN_RESET_TTL_MS },
    now,
  );

const redeem = (token: string, passwordHash: string) =>
  db.transaction((tx) => redeemResetLink(tx, { token, passwordHash }));

beforeAll(async () => {
  ours = await organization("ours");
  theirs = await organization("theirs");
});

afterAll(async () => {
  // Deleting the accounts cascades to their links and sessions.
  await db.delete(users).where(inArray(users.organizationId, organizationIds));
  await db
    .delete(organizations)
    .where(inArray(organizations.id, organizationIds));
  await client.end();
});

describe("finding accounts", () => {
  it("finds an account by email, in any case", async () => {
    const user = await account("found");
    expect((await findAccountByEmail(db, user.email.toUpperCase()))?.id).toBe(
      user.id,
    );
    expect(await findAccountByEmail(db, emailFor("nobody"))).toBeUndefined();
  });

  it("finds an organization's account only in that organization", async () => {
    const user = await account("scoped");
    expect(
      (
        await findOrganizationAccount(db, {
          organizationId: ours,
          userId: user.id,
        })
      )?.id,
    ).toBe(user.id);
    expect(
      await findOrganizationAccount(db, {
        organizationId: theirs,
        userId: user.id,
      }),
    ).toBeUndefined();
    expect(
      await findOrganizationAccount(db, {
        organizationId: ours,
        userId: "not-a-uuid",
      }),
    ).toBeUndefined();
  });
});

describe("reset links", () => {
  it("are stored only as a hash and expire", async () => {
    const user = await account("stored");
    const now = new Date();
    const { token, expiresAt } = await link(user.id, now);
    expect(expiresAt.getTime()).toBe(now.getTime() + ADMIN_RESET_TTL_MS);
    const [stored] = await db
      .select()
      .from(passwordResetLinks)
      .where(eq(passwordResetLinks.userId, user.id));
    expect(Object.values(stored)).not.toContain(token);
    expect(stored.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect((await findUsableResetLink(db, token))?.id).toBe(user.id);
    expect(
      await findUsableResetLink(db, token, new Date(expiresAt.getTime() + 1)),
    ).toBeNull();
    expect(await findUsableResetLink(db, "not a token")).toBeNull();
  });

  it("set the password once, sign out, and lift a lockout", async () => {
    const user = await account("used");
    await createSession(db, user.id);
    await createSession(db, user.id);
    const lockout = rateLimitKey(RATE_LIMITS.signInEmail, user.email);
    await hitRateLimit(db, RATE_LIMITS.signInEmail, lockout);
    const { token } = await link(user.id);

    const newPassword = "a brand new long password";
    const result = await redeem(token, await hashPassword(newPassword));
    expect(result).toMatchObject({ ok: true, signedOut: 2 });
    expect(
      await db.select().from(sessions).where(eq(sessions.userId, user.id)),
    ).toEqual([]);
    expect(
      await verifyCredentials(db, { email: user.email, password: oldPassword }),
    ).toBeNull();
    expect(
      (
        await verifyCredentials(db, {
          email: user.email,
          password: newPassword,
        })
      )?.id,
    ).toBe(user.id);
    const after = await hitRateLimit(db, RATE_LIMITS.signInEmail, lockout);
    expect(after.limited).toBe(false);

    // Used up: neither found nor usable again.
    expect(await findUsableResetLink(db, token)).toBeNull();
    expect(
      await redeem(token, await hashPassword("another long password")),
    ).toEqual({ ok: false });
  });

  it("only the latest works", async () => {
    const user = await account("latest");
    const first = await link(user.id);
    const second = await link(user.id);
    expect(await findUsableResetLink(db, first.token)).toBeNull();
    expect((await findUsableResetLink(db, second.token))?.id).toBe(user.id);
  });

  it("refuse an expired link", async () => {
    const user = await account("expired");
    const { token } = await link(user.id, new Date("2026-01-01T00:00:00Z"));
    expect(
      await redeem(token, await hashPassword("a later long password")),
    ).toEqual({ ok: false });
    expect(
      await verifyCredentials(db, { email: user.email, password: oldPassword }),
    ).not.toBeNull();
  });

  it("set the password once when used twice at once", async () => {
    const user = await account("race");
    const { token } = await link(user.id);
    const hash = await hashPassword("a racing long password");
    const results = await Promise.all([
      redeem(token, hash),
      redeem(token, hash),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });
});
