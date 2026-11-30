import { describe, expect, it } from "vitest";
import {
  generateResetToken,
  parseResetRequest,
  resetEmail,
  resetEmailConfig,
  resetUrl,
} from "./password-reset";

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

describe("resetEmailConfig", () => {
  it("uses SMTP_URL and EMAIL_FROM", () => {
    expect(
      resetEmailConfig({
        SMTP_URL: " smtps://user:pass@mail.example.com:465 ",
        EMAIL_FROM: "billing@example.com",
      }),
    ).toEqual({
      smtpUrl: "smtps://user:pass@mail.example.com:465",
      from: "billing@example.com",
    });
  });

  it("falls back to the budget alerts' mail settings", () => {
    expect(
      resetEmailConfig({
        BUDGET_ALERT_SMTP_URL: "smtp://mail.example.com:587",
        BUDGET_ALERT_EMAIL_FROM: "alerts@example.com",
        EMAIL_FROM: "",
      }),
    ).toEqual({
      smtpUrl: "smtp://mail.example.com:587",
      from: "alerts@example.com",
    });
  });

  it("is off when incomplete or invalid", () => {
    expect(resetEmailConfig({})).toBeNull();
    expect(
      resetEmailConfig({ SMTP_URL: "smtp://mail.example.com" }),
    ).toBeNull();
    expect(
      resetEmailConfig({
        SMTP_URL: "https://mail.example.com",
        EMAIL_FROM: "a@example.com",
      }),
    ).toBeNull();
    expect(
      resetEmailConfig({
        SMTP_URL: "smtp://mail.example.com",
        EMAIL_FROM: "not an email",
      }),
    ).toBeNull();
  });
});

describe("parseResetRequest", () => {
  it("normalizes the email like account emails", () => {
    expect(
      parseResetRequest(form({ email: "  Someone@Example.COM " })),
    ).toEqual({ ok: true, email: "someone@example.com" });
  });

  it("refuses a missing or malformed email", () => {
    for (const email of ["", "nope", "a@"]) {
      expect(parseResetRequest(form({ email })).ok, email).toBe(false);
    }
    expect(parseResetRequest(new FormData()).ok).toBe(false);
  });
});

describe("reset links", () => {
  it("point at the reset page on the request's host", () => {
    const { token } = generateResetToken();
    expect(resetUrl(token, { host: "app.example.com", proto: "https" })).toBe(
      `https://app.example.com/reset-password/${token}`,
    );
  });

  it("are emailed with the link and no account details", () => {
    const url = "https://app.example.com/reset-password/abc";
    const email = resetEmail(url);
    expect(email.text).toContain(url);
    expect(email.text).toContain("works once");
    expect(email.subject).toMatch(/password/i);
  });
});
