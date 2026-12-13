import "dotenv/config";
import { randomUUID } from "node:crypto";
import { eq, inArray, like } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env";
import { hashPassword } from "@/lib/passwords";
import { MAX_SIGN_UP_ATTEMPTS, SIGN_UP_CODE_TTL_MS } from "@/lib/sign-up";
import { createUser, verifyCredentials } from "./auth";
import { auditLog, organizations, signUpRequests, users } from "./schema";
import { completeSignUp, resendSignUpCode, startSignUp } from "./sign-up";

// Runs against the database in DATABASE_URL after `npm run db:migrate`.
// Two connections, so the concurrent case really runs concurrently.
const client = postgres(parseEnv().DATABASE_URL, {
  max: 2,
  onnotice: () => {},
});
const db = drizzle(client);

const run = randomUUID().slice(0, 8);
const password = "a long sign-up password";
const emails: string[] = [];
let passwordHash: string;

const emailFor = (name: string) => {
  const email = `signup-${name}-${run}@example.com`;
  emails.push(email);
  return email;
};

async function start(name: string, now?: Date) {
  passwordHash ??= await hashPassword(password);
  const email = emailFor(name);
  const started = await startSignUp(
    db,
    { email, passwordHash, organizationName: `Team ${name} ${run}` },
    now,
  );
  if (started.status !== "code") throw new Error("expected a code");
  return { email, code: started.code };
}

const complete = (email: string, code: string, now?: Date) =>
  db.transaction((tx) => completeSignUp(tx, { email, code }, now));

const wrong = (code: string) =>
  String((Number(code) + 1) % 1_000_000).padStart(6, "0");

afterAll(async () => {
  // Only the organizations sign-up made, all named "Team … <run>": accounts
  // made with createUser are in the default one, which must stay.
  const created = await db
    .select({ id: organizations.id })
    .from(organizations)
    .where(like(organizations.name, `Team % ${run}`));
  const organizationIds = created.map((row) => row.id);
  await db.delete(signUpRequests).where(inArray(signUpRequests.email, emails));
  await db.delete(users).where(inArray(users.email, emails));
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

describe("signing up", () => {
  it("stores only hashes, then creates an organization and its admin", async () => {
    const { email, code } = await start("happy");
    const [pending] = await db
      .select()
      .from(signUpRequests)
      .where(eq(signUpRequests.email, email));
    expect(pending.codeHash).not.toContain(code);
    expect(pending.passwordHash).not.toContain(password);

    const result = await complete(email, code);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.user).toMatchObject({ email, role: "admin" });
    expect(result.user.organizationId).toBe(result.organization.id);
    expect(result.organization.name).toBe(`Team happy ${run}`);
    expect(result.organization.slug).toMatch(/^team-happy-/);

    // Signs in with the chosen password, and the code is used up.
    expect((await verifyCredentials(db, { email, password }))?.id).toBe(
      result.user.id,
    );
    expect(await complete(email, code)).toEqual({
      ok: false,
      error: "invalid_code",
    });

    const entries = await db
      .select({ action: auditLog.action, actor: auditLog.actorUserId })
      .from(auditLog)
      .where(eq(auditLog.organizationId, result.organization.id));
    expect(entries.map((entry) => entry.action).sort()).toEqual([
      "account.created",
      "organization.created",
    ]);
    expect(entries.every((entry) => entry.actor === result.user.id)).toBe(true);
  });

  it("stores nothing for an email that already has an account", async () => {
    const email = emailFor("existing");
    const made = await createUser(db, { email, password });
    expect(made.ok).toBe(true);
    expect(
      await startSignUp(db, {
        email: email.toUpperCase(),
        passwordHash: "unused",
        organizationName: "Unused",
      }),
    ).toEqual({ status: "existing_account" });
    expect(
      await db
        .select()
        .from(signUpRequests)
        .where(eq(signUpRequests.email, email)),
    ).toHaveLength(0);
    expect(await resendSignUpCode(db, email)).toBeNull();
  });

  it("refuses an expired code", async () => {
    const past = new Date(Date.now() - SIGN_UP_CODE_TTL_MS - 60_000);
    const { email, code } = await start("expired", past);
    expect(await complete(email, code)).toEqual({
      ok: false,
      error: "invalid_code",
    });
  });

  it("stops working after too many wrong codes", async () => {
    const { email, code } = await start("guessed");
    for (let i = 0; i < MAX_SIGN_UP_ATTEMPTS; i++) {
      expect((await complete(email, wrong(code))).ok).toBe(false);
    }
    // The right code no longer helps once the tries are used up.
    expect(await complete(email, code)).toEqual({
      ok: false,
      error: "invalid_code",
    });
  });

  it("only the latest code works, and a new one restores the tries", async () => {
    const { email, code: first } = await start("resent");
    await complete(email, wrong(first));
    const resent = await resendSignUpCode(db, email);
    expect(resent).not.toBeNull();
    if (!resent) return;
    const [pending] = await db
      .select({ attempts: signUpRequests.attempts })
      .from(signUpRequests)
      .where(eq(signUpRequests.email, email));
    expect(pending.attempts).toBe(0);
    if (resent.code !== first) {
      expect((await complete(email, first)).ok).toBe(false);
    }
    expect((await complete(email, resent.code)).ok).toBe(true);
  });

  it("creates one account when the code is sent twice at once", async () => {
    const { email, code } = await start("race");
    const results = await Promise.all([
      complete(email, code),
      complete(email, code),
    ]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(
      await db.select().from(users).where(eq(users.email, email)),
    ).toHaveLength(1);
  });

  it("leaves no empty organization when the email was taken meanwhile", async () => {
    const { email, code } = await start("taken");
    const made = await createUser(db, { email, password });
    expect(made.ok).toBe(true);
    expect(await complete(email, code)).toEqual({
      ok: false,
      error: "email_taken",
    });
    expect(
      await db
        .select({ id: organizations.id })
        .from(organizations)
        .where(eq(organizations.name, `Team taken ${run}`)),
    ).toHaveLength(0);
  });
});
