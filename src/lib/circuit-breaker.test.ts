import { describe, expect, it } from "vitest";
import { parseBreakerForm } from "./breaker-form";
import {
  breakerChecks,
  breakerScope,
  decideBreaker,
  tripReasons,
  type BreakerPolicy,
  type WindowActivity,
} from "./circuit-breaker";

const now = new Date("2026-12-15T12:00:00Z");
const later = (seconds: number) => new Date(now.getTime() + seconds * 1000);

const policy: BreakerPolicy = {
  mode: "enforce",
  windowSeconds: 60,
  maxWindowSpendMicros: 1_000_000n,
  maxWindowRequests: 10,
  maxStepMicros: 500_000n,
  cooldownSeconds: 300,
};
const quiet: WindowActivity = {
  spendMicros: 0n,
  requests: 0,
  probesInFlight: 0,
  probesMade: 0,
};

describe("breakerScope", () => {
  it("judges the narrowest scope named", () => {
    expect(breakerScope({ runId: "r", customerId: "c" })).toEqual({
      scope: "run",
      key: "r",
    });
    expect(breakerScope({ customerId: "c" })).toEqual({
      scope: "customer",
      key: "c",
    });
    expect(breakerScope({})).toEqual({ scope: "project", key: "" });
  });
});

describe("tripReasons", () => {
  it("lets a step use up exactly what the window allows", () => {
    expect(
      tripReasons(policy, { ...quiet, spendMicros: 600_000n }, 400_000n),
    ).toEqual([]);
    expect(
      tripReasons(policy, { ...quiet, spendMicros: 600_001n }, 400_000n),
    ).toEqual(["window_spend"]);
  });

  it("counts this request against the request limit", () => {
    expect(tripReasons(policy, { ...quiet, requests: 9 }, 0n)).toEqual([]);
    expect(tripReasons(policy, { ...quiet, requests: 10 }, 0n)).toEqual([
      "window_requests",
    ]);
  });

  it("trips on one step over the step limit", () => {
    expect(tripReasons(policy, quiet, 500_001n)).toEqual(["step_cost"]);
  });

  it("never trips on a limit that isn't set", () => {
    const none: BreakerPolicy = {
      ...policy,
      maxWindowSpendMicros: null,
      maxWindowRequests: null,
      maxStepMicros: null,
    };
    expect(
      tripReasons(
        none,
        { ...quiet, spendMicros: 10n ** 12n, requests: 1e6 },
        10n ** 9n,
      ),
    ).toEqual([]);
  });
});

describe("decideBreaker", () => {
  it("stays closed within the limits", () => {
    const d = decideBreaker(policy, null, quiet, 100_000n, now);
    expect(d).toMatchObject({
      refuse: false,
      state: "closed",
      transition: null,
    });
  });

  it("opens on a trip and refuses that step", () => {
    const d = decideBreaker(policy, null, quiet, 600_000n, now);
    expect(d).toMatchObject({
      refuse: true,
      refusal: "circuit_open",
      state: "open",
      transition: "opened",
      reasons: ["step_cost"],
      retryAt: later(300),
    });
  });

  it("refuses everything while open, until the cooldown ends", () => {
    const open = {
      state: "open" as const,
      retryAt: later(300),
      halfOpenAt: null,
    };
    expect(decideBreaker(policy, open, quiet, 1n, later(299))).toMatchObject({
      refuse: true,
      refusal: "circuit_open",
      transition: null,
    });
    // After it, this step is the probe.
    expect(decideBreaker(policy, open, quiet, 1n, later(300))).toMatchObject({
      refuse: false,
      state: "half_open",
      transition: "half_opened",
      halfOpenAt: later(300),
    });
  });

  it("lets one probe through at a time", () => {
    const half = {
      state: "half_open" as const,
      retryAt: null,
      halfOpenAt: now,
    };
    expect(
      decideBreaker(
        policy,
        half,
        { ...quiet, probesMade: 1, probesInFlight: 1 },
        1n,
        later(1),
      ),
    ).toMatchObject({
      refuse: true,
      refusal: "circuit_probing",
      state: "half_open",
    });
  });

  it("closes once a probe finished and the next step is within the limits", () => {
    const half = {
      state: "half_open" as const,
      retryAt: null,
      halfOpenAt: now,
    };
    expect(
      decideBreaker(policy, half, { ...quiet, probesMade: 1 }, 1n, later(1)),
    ).toMatchObject({ refuse: false, state: "closed", transition: "closed" });
  });

  it("opens again when a probe would pass a limit, so a probe can't overspend", () => {
    const half = {
      state: "half_open" as const,
      retryAt: null,
      halfOpenAt: now,
    };
    expect(
      decideBreaker(
        policy,
        half,
        { ...quiet, spendMicros: 900_000n },
        200_000n,
        later(1),
      ),
    ).toMatchObject({
      refuse: true,
      state: "open",
      transition: "reopened",
      reasons: ["window_spend"],
    });
  });

  it("changes state in monitor mode but refuses nothing", () => {
    const monitor = { ...policy, mode: "monitor" as const };
    expect(decideBreaker(monitor, null, quiet, 600_000n, now)).toMatchObject({
      refuse: false,
      state: "open",
      transition: "opened",
    });
  });
});

describe("parseBreakerForm", () => {
  const form = (values: Record<string, string>) => {
    const data = new FormData();
    for (const [key, value] of Object.entries(values)) data.set(key, value);
    return data;
  };
  const valid = {
    breakerMode: "enforce",
    breakerWindowSeconds: "300",
    breakerMaxWindowSpendUsd: "5",
    breakerMaxWindowRequests: "",
    breakerMaxStepUsd: "",
    breakerCooldownSeconds: "600",
  };

  it("accepts limits and treats empty ones as none", () => {
    expect(parseBreakerForm(form(valid))).toEqual({
      ok: true,
      values: {
        breakerMode: "enforce",
        breakerWindowSeconds: 300,
        breakerMaxWindowSpendUsd: "5",
        breakerMaxWindowRequests: null,
        breakerMaxStepUsd: null,
        breakerCooldownSeconds: 600,
        breakerCustomerMaxWindowSpendUsd: null,
        breakerCustomerMaxWindowRequests: null,
        breakerProjectMaxWindowSpendUsd: null,
        breakerProjectMaxWindowRequests: null,
      },
    });
  });

  it("counts a limit across runs as a limit", () => {
    const result = parseBreakerForm(
      form({
        ...valid,
        breakerMaxWindowSpendUsd: "",
        breakerProjectMaxWindowRequests: "50",
      }),
    );
    expect(result.ok && result.values.breakerProjectMaxWindowRequests).toBe(50);
  });

  it("needs a limit unless the breaker is off", () => {
    const none = { ...valid, breakerMaxWindowSpendUsd: "" };
    const result = parseBreakerForm(form(none));
    expect(!result.ok && result.state.fieldErrors.breakerMode).toMatch(
      /at least one limit/,
    );
    expect(parseBreakerForm(form({ ...none, breakerMode: "off" })).ok).toBe(
      true,
    );
  });

  it.each([
    ["breakerMode", "on"],
    ["breakerWindowSeconds", "0"],
    ["breakerWindowSeconds", "86401"],
    ["breakerCooldownSeconds", "1.5"],
    ["breakerMaxWindowSpendUsd", "1.234"],
    ["breakerMaxWindowRequests", "-1"],
    ["breakerCustomerMaxWindowSpendUsd", "abc"],
    ["breakerCustomerMaxWindowRequests", "0"],
    ["breakerProjectMaxWindowSpendUsd", "-2"],
    ["breakerProjectMaxWindowRequests", "1.5"],
  ])("refuses %s = %j", (field, value) => {
    const result = parseBreakerForm(form({ ...valid, [field]: value }));
    expect(
      !result.ok && result.state.fieldErrors[field as "breakerMode"],
    ).toBeTruthy();
  });
});

describe("breakerChecks", () => {
  const policy: BreakerPolicy = {
    mode: "enforce",
    windowSeconds: 300,
    maxWindowSpendMicros: 1_000_000n,
    maxWindowRequests: 5,
    maxStepMicros: 500_000n,
    cooldownSeconds: 600,
  };
  const scopes = (p: BreakerPolicy, request: object) =>
    breakerChecks(p, request).map((c) => `${c.scope}:${c.key}`);

  it("checks only the narrowest scope without limits across runs", () => {
    expect(scopes(policy, { runId: "r", customerId: "c" })).toEqual(["run:r"]);
    expect(scopes(policy, { customerId: "c" })).toEqual(["customer:c"]);
    expect(scopes(policy, {})).toEqual(["project:"]);
    const none = { maxWindowSpendMicros: null, maxWindowRequests: null };
    expect(
      scopes(
        { ...policy, wider: { customer: none, project: none } },
        {
          runId: "r",
          customerId: "c",
        },
      ),
    ).toEqual(["run:r"]);
  });

  it("adds the customer and the project, on their own limits", () => {
    const wider = {
      customer: { maxWindowSpendMicros: null, maxWindowRequests: 20 },
      project: { maxWindowSpendMicros: 9_000_000n, maxWindowRequests: null },
    };
    const checks = breakerChecks(
      { ...policy, wider },
      { runId: "r", customerId: "c" },
    );
    expect(checks.map((c) => c.scope)).toEqual(["run", "customer", "project"]);
    expect(checks[0].policy).toMatchObject({
      maxWindowRequests: 5,
      maxStepMicros: 500_000n,
    });
    expect(checks[1].policy).toMatchObject({
      maxWindowSpendMicros: null,
      maxWindowRequests: 20,
      maxStepMicros: null,
    });
    expect(checks[2].policy).toMatchObject({
      maxWindowSpendMicros: 9_000_000n,
      maxWindowRequests: null,
    });
    // Without a run the customer is the narrowest: the lower limit applies.
    const own = breakerChecks(
      {
        ...policy,
        wider: {
          ...wider,
          customer: { ...wider.customer, maxWindowRequests: 3 },
        },
      },
      { customerId: "c" },
    );
    expect(own.map((c) => c.scope)).toEqual(["customer", "project"]);
    expect(own[0].policy.maxWindowRequests).toBe(3);
  });
});
