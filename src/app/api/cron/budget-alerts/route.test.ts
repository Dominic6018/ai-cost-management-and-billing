import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/db/alert-routing", () => ({ alertRouting: vi.fn() }));
vi.mock("@/db/budget-notifications", () => ({
  runBudgetAlerts: vi.fn(async () => [{ outcome: "sent" }]),
  runSpendSignalAlerts: vi.fn(async () => []),
}));
vi.mock("@/db/customer-limit-alerts", () => ({
  runCustomerLimitAlerts: vi.fn(async () => []),
}));
vi.mock("@/db/circuit-alerts", () => ({
  runCircuitAlerts: vi.fn(async () => []),
}));

const { alertRouting } = await import("@/db/alert-routing");
const { runBudgetAlerts } = await import("@/db/budget-notifications");
const { GET } = await import("./route");

const call = () =>
  GET(
    new Request("https://costs.example.com/api/cron/budget-alerts", {
      headers: { authorization: "Bearer cron-secret-for-tests" },
    }),
  );

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "cron-secret-for-tests");
  // No BUDGET_ALERT_* destination: only organizations' recipients.
  for (const name of [
    "BUDGET_ALERT_WEBHOOK_URL",
    "BUDGET_ALERT_SLACK_WEBHOOK_URL",
    "BUDGET_ALERT_SMTP_URL",
    "BUDGET_ALERT_EMAIL_FROM",
    "BUDGET_ALERT_EMAIL_TO",
  ]) {
    vi.stubEnv(name, "");
  }
  vi.stubEnv("SMTP_URL", "smtp://mail.example.com");
  vi.stubEnv("EMAIL_FROM", "alerts@example.com");
  vi.mocked(runBudgetAlerts).mockClear();
});
afterEach(() => vi.unstubAllEnvs());

describe("GET /api/cron/budget-alerts", () => {
  it("runs with only organizations' alert recipients to send to", async () => {
    vi.mocked(alertRouting).mockResolvedValue({ any: true } as never);
    const response = await call();
    expect(await response.json()).toEqual({ checked: 1, sent: 1, failed: 0 });
    expect(runBudgetAlerts).toHaveBeenCalledWith(
      {},
      {
        config: {
          sender: {
            smtpUrl: "smtp://mail.example.com",
            from: "alerts@example.com",
          },
        },
      },
    );
  });

  it("does nothing when no organization's alerts go anywhere", async () => {
    vi.mocked(alertRouting).mockResolvedValue({ any: false } as never);
    const body = await (await call()).json();
    expect(body).toMatchObject({ checked: 0 });
    expect(runBudgetAlerts).not.toHaveBeenCalled();
  });
});
