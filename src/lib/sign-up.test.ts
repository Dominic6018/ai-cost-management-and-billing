import { describe, expect, it } from "vitest";
import { SLUG_PATTERN } from "./projects";
import {
  defaultOrganizationName,
  existingAccountEmail,
  generateSignUpCode,
  hashSignUpCode,
  normalizeSignUpCode,
  organizationSlug,
  parseSignUpEmail,
  parseSignUpForm,
  signUpCodeEmail,
  signUpDelivery,
} from "./sign-up";

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

const valid = {
  email: " Ada.Lovelace@Example.com ",
  organizationName: " Analytical Engines ",
  password: "a long enough password",
  confirmPassword: "a long enough password",
};

describe("generateSignUpCode", () => {
  it("makes six digits, keeping leading zeros", () => {
    for (let i = 0; i < 200; i++) {
      expect(generateSignUpCode()).toMatch(/^\d{6}$/);
    }
  });
});

describe("hashSignUpCode", () => {
  it("ties the code to the address", () => {
    expect(hashSignUpCode("a@example.com", "123456")).toMatch(/^[0-9a-f]{64}$/);
    expect(hashSignUpCode("a@example.com", "123456")).toBe(
      hashSignUpCode("a@example.com", "123456"),
    );
    expect(hashSignUpCode("a@example.com", "123456")).not.toBe(
      hashSignUpCode("b@example.com", "123456"),
    );
  });
});

describe("normalizeSignUpCode", () => {
  it("accepts six digits with spaces or a dash", () => {
    expect(normalizeSignUpCode("012345")).toBe("012345");
    expect(normalizeSignUpCode(" 012 345 ")).toBe("012345");
    expect(normalizeSignUpCode("012-345")).toBe("012345");
  });

  it("refuses anything else", () => {
    for (const value of ["", "12345", "1234567", "12a456", null, 123456]) {
      expect(normalizeSignUpCode(value)).toBeNull();
    }
  });
});

describe("signUpDelivery", () => {
  const smtp = {
    SMTP_URL: "smtps://user:pass@mail.example.com:465",
    EMAIL_FROM: "hello@example.com",
  };

  it("emails codes when a mail server is set up", () => {
    expect(signUpDelivery({ ...smtp, NODE_ENV: "production" })).toEqual({
      kind: "email",
      config: {
        smtpUrl: "smtps://user:pass@mail.example.com:465",
        from: "hello@example.com",
      },
    });
  });

  it("is off with SIGN_UP=off, whatever else is set", () => {
    expect(signUpDelivery({ ...smtp, SIGN_UP: "off" })).toBeNull();
    expect(signUpDelivery({ ...smtp, SIGN_UP: " OFF " })).toBeNull();
  });

  it("is off in production without a mail server", () => {
    expect(signUpDelivery({ NODE_ENV: "production" })).toBeNull();
    expect(signUpDelivery({})).toBeNull();
  });

  it("writes codes to the console in development without one", () => {
    expect(signUpDelivery({ NODE_ENV: "development" })).toEqual({
      kind: "console",
    });
  });
});

describe("parseSignUpForm", () => {
  it("normalizes the email and trims the team name", () => {
    expect(parseSignUpForm(form(valid))).toEqual({
      ok: true,
      email: "ada.lovelace@example.com",
      password: "a long enough password",
      organizationName: "Analytical Engines",
    });
  });

  it("names the team after the email when it's left empty", () => {
    const parsed = parseSignUpForm(form({ ...valid, organizationName: "" }));
    expect(parsed).toMatchObject({
      ok: true,
      organizationName: "Ada Lovelace's team",
    });
  });

  it.each([
    [{ email: "not-an-email" }, "Enter your email address"],
    [{ organizationName: "x".repeat(101) }, "100 characters"],
    [{ password: "short", confirmPassword: "short" }, "at least 12"],
    [{ confirmPassword: "something else" }, "don't match"],
  ] as [Partial<typeof valid>, string][])("refuses %o", (change, message) => {
    const parsed = parseSignUpForm(form({ ...valid, ...change }));
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.state.step).toBe("details");
    expect(parsed.state.error).toContain(message);
    // What was typed comes back, never the password.
    expect(parsed.state.email).toBe(change.email ?? valid.email);
    expect(JSON.stringify(parsed.state)).not.toContain(valid.password);
  });
});

describe("parseSignUpEmail", () => {
  it("normalizes like account emails", () => {
    expect(parseSignUpEmail(form({ email: " A@Example.COM " }))).toBe(
      "a@example.com",
    );
    expect(parseSignUpEmail(form({ email: "nope" }))).toBeNull();
  });
});

describe("defaultOrganizationName", () => {
  it("makes a name from the address", () => {
    expect(defaultOrganizationName("grace_hopper@navy.mil")).toBe(
      "Grace Hopper's team",
    );
    expect(defaultOrganizationName("@example.com")).toBe("My team");
  });
});

describe("organizationSlug", () => {
  it("is a valid slug with the given suffix", () => {
    expect(organizationSlug("Acme AI, Inc.", "abc123")).toBe(
      "acme-ai-inc-abc123",
    );
    expect(organizationSlug("Café Été", "abc123")).toBe("cafe-ete-abc123");
  });

  it("falls back for names with no letters or digits", () => {
    expect(organizationSlug("日本語チーム", "abc123")).toBe("team-abc123");
    expect(organizationSlug("---", "abc123")).toBe("team-abc123");
  });

  it("adds a random suffix and stays within 64 characters", () => {
    const a = organizationSlug("x".repeat(200));
    const b = organizationSlug("x".repeat(200));
    expect(a).toMatch(SLUG_PATTERN);
    expect(a.length).toBeLessThanOrEqual(64);
    expect(a).not.toBe(b);
  });
});

describe("emails", () => {
  it("puts the code in the subject and body", () => {
    const email = signUpCodeEmail("042917");
    expect(email.subject).toContain("042917");
    expect(email.text).toContain("    042917");
    expect(email.text).toContain("15 minutes");
  });

  it("tells an existing account's owner how to sign in", () => {
    const email = existingAccountEmail({
      signIn: "https://app.example.com/login",
      reset: "https://app.example.com/forgot-password",
    });
    expect(email.subject).toContain("already have");
    expect(email.text).toContain("https://app.example.com/login");
    expect(email.text).toContain("https://app.example.com/forgot-password");
    expect(email.text).not.toMatch(/\d{6}/);
  });
});
