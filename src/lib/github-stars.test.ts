import { describe, expect, it, vi } from "vitest";
import { createStarCounter, formatStars } from "./github-stars";

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

describe("createStarCounter", () => {
  it("asks GitHub once an hour, however many pages are shown", async () => {
    let time = 0;
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(reply({ stargazers_count: 13 }))
      .mockResolvedValueOnce(reply({ stargazers_count: 14 }));
    const stars = createStarCounter(fetcher, () => time);
    expect(await Promise.all([stars(), stars()])).toEqual([13, 13]);
    time = 60 * 60 * 1000 - 1;
    expect(await stars()).toBe(13);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][0]).toBe(
      "https://api.github.com/repos/Dominic6018/ai-cost-management-and-billing",
    );
    time += 1;
    expect(await stars()).toBe(14);
  });

  it("gives no count when GitHub fails, without asking again at once", async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error("down"));
    const stars = createStarCounter(fetcher, () => 0);
    expect(await stars()).toBeNull();
    expect(await stars()).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("keeps the last count through a refusal or an odd reply", async () => {
    let time = 0;
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(reply({ stargazers_count: 13 }))
      .mockResolvedValueOnce(reply({ message: "rate limited" }, 403))
      .mockResolvedValueOnce(reply({ stargazers_count: "many" }));
    const stars = createStarCounter(fetcher, () => time);
    for (let i = 0; i < 3; i++) {
      expect(await stars()).toBe(13);
      time += 60 * 60 * 1000;
    }
  });
});

it("shortens large counts", () => {
  expect([0, 13, 999, 1_234, 62_200].map(formatStars)).toEqual([
    "0",
    "13",
    "999",
    "1.2K",
    "62.2K",
  ]);
});
