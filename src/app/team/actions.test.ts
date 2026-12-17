import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/db/auth";
import { can } from "@/lib/roles";

const state = vi.hoisted(() => ({
  user: null as unknown as SessionUser,
  entries: [] as unknown[],
}));

vi.mock("@/db", () => ({ db: {} }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect ${url}`);
  }),
}));
vi.mock("@/lib/auth", async () => {
  const { can } = await import("@/lib/roles");
  return {
    requirePermission: vi.fn(async (permission: Parameters<typeof can>[1]) => {
      if (!can(state.user, permission)) throw new Error("redirect /no-access");
      return state.user;
    }),
  };
});
// Runs the change as audited does, keeping the entry it would write.
vi.mock("@/db/audit", () => ({
  userActor: (user: SessionUser) => ({ userId: user.id }),
  audited: vi.fn(
    async (
      _db: unknown,
      _actor: unknown,
      change: (tx: unknown) => Promise<{ result: unknown; entry: unknown }>,
    ) => {
      const { result, entry } = await change({});
      if (entry) state.entries.push(entry);
      return result;
    },
  ),
}));
vi.mock("@/db/alert-recipients", () => ({ setAlertRecipients: vi.fn() }));

const { setAlertRecipients } = await import("@/db/alert-recipients");
const { setAlertRecipientsAction } = await import("./actions");

const ORG = "11111111-1111-4111-8111-111111111111";
const userOf = (role: SessionUser["role"]) =>
  ({
    id: "22222222-2222-4222-8222-222222222222",
    email: "admin@example.com",
    role,
    organizationId: ORG,
  }) as SessionUser;

function form(...ids: string[]) {
  const data = new FormData();
  for (const id of ids) data.append("alertRecipient", id);
  return data;
}

beforeEach(() => {
  vi.mocked(setAlertRecipients).mockReset();
  state.entries = [];
});

describe("setAlertRecipientsAction", () => {
  it("is refused for anyone but an admin, before changing anything", async () => {
    for (const role of ["member", "viewer"] as const) {
      state.user = userOf(role);
      expect(can(state.user, "team:manage")).toBe(false);
      await expect(setAlertRecipientsAction(form("a"))).rejects.toThrow(
        "redirect /no-access",
      );
    }
    expect(setAlertRecipients).not.toHaveBeenCalled();
    expect(state.entries).toEqual([]);
  });

  it("sets the checked accounts in the admin's own organization, and audits it", async () => {
    state.user = userOf("admin");
    vi.mocked(setAlertRecipients).mockResolvedValue({
      ok: true,
      added: ["b@example.com"],
      removed: ["a@example.com"],
    });
    await expect(setAlertRecipientsAction(form("id-b"))).rejects.toThrow(
      "redirect /team?status=alerts_saved",
    );
    expect(setAlertRecipients).toHaveBeenCalledWith(
      {},
      {
        organizationId: ORG,
        userIds: ["id-b"],
      },
    );
    expect(state.entries).toEqual([
      {
        action: "organization.alert_recipients_changed",
        target: "alert emails",
        details: { added: ["b@example.com"], removed: ["a@example.com"] },
      },
    ]);
  });

  it("changes and audits nothing for an account outside the organization", async () => {
    state.user = userOf("admin");
    vi.mocked(setAlertRecipients).mockResolvedValue({
      ok: false,
      error: "not_in_organization",
    });
    await expect(setAlertRecipientsAction(form("elsewhere"))).rejects.toThrow(
      "redirect /team?status=alerts_not_in_organization",
    );
    expect(state.entries).toEqual([]);
  });
});
