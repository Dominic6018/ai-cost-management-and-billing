// Exercises the running app's API with the demo agency's key and prints
// what it really does, for the scenes that show it: duplicate usage,
// concurrent holds against a $10 run budget, and a retry loop opening the
// circuit breaker while other customers carry on. The results are written
// to the given JSON file and quoted in the video's evidence register.
//
// Usage: node verify-api.mjs <base URL> <key file> <out.json>
import { readFileSync, writeFileSync } from "node:fs";

const [base, keyFile, out] = process.argv.slice(2);
const key = readFileSync(keyFile, "utf8").trim();
const post = async (path, body) => {
  const response = await fetch(`${base}${path}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
  return {
    status: response.status,
    body: await response.json().catch(() => null),
  };
};
const stamp = Date.now();
const results = {};

// 1. The same usage record sent twice.
const usage = {
  provider: "openai",
  model: "gpt-4.1",
  inputTokens: 1200,
  outputTokens: 400,
  requestId: `retry-dup-${stamp}`,
  customerId: "customer-c",
  feature: "inbox-triage-agent",
};
const first = await post("/api/usage", usage);
const second = await post("/api/usage", usage);
results.duplicate = { first, second };

// 2. Ten holds of $2 at once, in one run with a $10 budget.
const run = `customer-c-burst-${stamp}`;
const holds = await Promise.all(
  Array.from({ length: 10 }, (_, i) =>
    post("/api/budget/reserve", {
      reservationId: `${run}-${i + 1}`,
      estimatedCostUsd: 2,
      runId: run,
      customerId: "customer-c",
    }),
  ),
);
results.concurrent = {
  allowed: holds.filter((h) => h.body?.allowed === true).length,
  denied: holds.filter((h) => h.body?.allowed === false).length,
  responses: holds,
};
for (let i = 0; i < 10; i++) {
  await post("/api/budget/release", { reservationId: `${run}-${i + 1}` });
}

// 3. An agent retrying one step over and over, in its own run.
const loop = `customer-c-retry-${stamp}`;
const attempts = [];
for (let i = 1; i <= 16; i++) {
  const r = await post("/api/budget/reserve", {
    reservationId: `${loop}-${i}`,
    estimatedCostUsd: 0.05,
    runId: loop,
    customerId: "customer-c",
  });
  attempts.push({ attempt: i, status: r.status, body: r.body });
}
results.retryLoop = {
  firstDenied: attempts.find((a) => a.body?.allowed === false)?.attempt ?? null,
  attempts,
};
// Meanwhile, Customer A's and B's agents.
results.others = {
  a: await post("/api/budget/reserve", {
    reservationId: `customer-a-${stamp}`,
    estimatedCostUsd: 0.05,
    runId: `customer-a-run-${stamp}`,
    customerId: "customer-a",
  }),
  b: await post("/api/budget/reserve", {
    reservationId: `customer-b-${stamp}`,
    estimatedCostUsd: 0.05,
    runId: `customer-b-run-${stamp}`,
    customerId: "customer-b",
  }),
};

writeFileSync(out, JSON.stringify(results, null, 2));
console.log(
  JSON.stringify(
    {
      duplicate: [first.status, first.body, second.status, second.body],
      concurrent: {
        allowed: results.concurrent.allowed,
        denied: results.concurrent.denied,
        sampleDenied: holds.find((h) => h.body?.allowed === false)?.body,
      },
      retryFirstDenied: results.retryLoop.firstDenied,
      deniedBody: attempts.find((a) => a.body?.allowed === false)?.body,
      others: [results.others.a.body, results.others.b.body],
    },
    null,
    1,
  ),
);
