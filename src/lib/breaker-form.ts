import { z } from "zod";
import { BREAKER_MODES, type BreakerMode } from "./circuit-breaker";
import { MAX_BUDGET_USD } from "./projects";

/** A day: the longest window or cooldown accepted. */
export const MAX_BREAKER_SECONDS = 24 * 60 * 60;

const text = z.string().trim();

const seconds = (label: string) =>
  text
    .refine(
      (value) => /^[1-9]\d*$/.test(value),
      `${label}: a whole number of seconds above 0`,
    )
    .transform(Number)
    .refine(
      (value) => value <= MAX_BREAKER_SECONDS,
      `${label}: at most ${MAX_BREAKER_SECONDS} seconds (a day)`,
    );

const optionalUsd = text
  .transform((value) => (value === "" ? null : value))
  .refine(
    (value) => value === null || /^\d+(\.\d{1,2})?$/.test(value),
    "Enter an amount like 5 or 2.50, or leave it empty for no limit",
  )
  .refine(
    (value) => value === null || Number(value) <= MAX_BUDGET_USD,
    "Too large",
  );

const optionalCount = text
  .transform((value) => (value === "" ? null : value))
  .refine(
    (value) => value === null || /^[1-9]\d{0,8}$/.test(value),
    "Enter a whole number above 0, or leave it empty for no limit",
  )
  .transform((value) => (value === null ? null : Number(value)));

/** The circuit breaker settings on a project's edit page. */
export const breakerFormSchema = z
  .object({
    breakerMode: z.enum(BREAKER_MODES, "Choose off, monitor or enforce"),
    breakerWindowSeconds: seconds("Window"),
    breakerMaxWindowSpendUsd: optionalUsd,
    breakerMaxWindowRequests: optionalCount,
    breakerMaxStepUsd: optionalUsd,
    breakerCooldownSeconds: seconds("Cooldown"),
    breakerCustomerMaxWindowSpendUsd: optionalUsd,
    breakerCustomerMaxWindowRequests: optionalCount,
    breakerProjectMaxWindowSpendUsd: optionalUsd,
    breakerProjectMaxWindowRequests: optionalCount,
  })
  .superRefine((values, ctx) => {
    const limits = [
      values.breakerMaxWindowSpendUsd,
      values.breakerMaxWindowRequests,
      values.breakerMaxStepUsd,
      values.breakerCustomerMaxWindowSpendUsd,
      values.breakerCustomerMaxWindowRequests,
      values.breakerProjectMaxWindowSpendUsd,
      values.breakerProjectMaxWindowRequests,
    ];
    if (values.breakerMode !== "off" && limits.every((v) => v === null)) {
      ctx.addIssue({
        code: "custom",
        path: ["breakerMode"],
        message: "Set at least one limit, or turn the breaker off",
      });
    }
  });

export type BreakerFormValues = z.infer<typeof breakerFormSchema>;

export const BREAKER_FIELDS = [
  "breakerMode",
  "breakerWindowSeconds",
  "breakerMaxWindowSpendUsd",
  "breakerMaxWindowRequests",
  "breakerMaxStepUsd",
  "breakerCooldownSeconds",
  "breakerCustomerMaxWindowSpendUsd",
  "breakerCustomerMaxWindowRequests",
  "breakerProjectMaxWindowSpendUsd",
  "breakerProjectMaxWindowRequests",
] as const;

export type BreakerField = (typeof BREAKER_FIELDS)[number];

export interface BreakerFormState {
  fieldErrors: Partial<Record<BreakerField, string>>;
  formError?: string;
  /** Set after a successful save. */
  saved?: boolean;
  values: Record<BreakerField, string>;
}

export type ParseBreakerFormResult =
  | { ok: true; values: BreakerFormValues }
  | { ok: false; state: BreakerFormState };

export function parseBreakerForm(formData: FormData): ParseBreakerFormResult {
  const raw = Object.fromEntries(
    BREAKER_FIELDS.map((name) => {
      const value = formData.get(name);
      return [name, typeof value === "string" ? value : ""];
    }),
  ) as Record<BreakerField, string>;
  const result = breakerFormSchema.safeParse(raw);
  if (result.success) return { ok: true, values: result.data };
  const { fieldErrors } = z.flattenError(result.error);
  return {
    ok: false,
    state: {
      values: raw,
      fieldErrors: Object.fromEntries(
        BREAKER_FIELDS.map((name) => [name, fieldErrors[name]?.[0]]),
      ) as BreakerFormState["fieldErrors"],
    },
  };
}

/** A project's saved settings as the form shows them. */
export function breakerFormValues(project: {
  breakerMode: BreakerMode;
  breakerWindowSeconds: number;
  breakerMaxWindowSpendUsd: string | null;
  breakerMaxWindowRequests: number | null;
  breakerMaxStepUsd: string | null;
  breakerCooldownSeconds: number;
  breakerCustomerMaxWindowSpendUsd: string | null;
  breakerCustomerMaxWindowRequests: number | null;
  breakerProjectMaxWindowSpendUsd: string | null;
  breakerProjectMaxWindowRequests: number | null;
}): Record<BreakerField, string> {
  return {
    breakerMode: project.breakerMode,
    breakerWindowSeconds: String(project.breakerWindowSeconds),
    breakerMaxWindowSpendUsd: project.breakerMaxWindowSpendUsd ?? "",
    breakerMaxWindowRequests:
      project.breakerMaxWindowRequests?.toString() ?? "",
    breakerMaxStepUsd: project.breakerMaxStepUsd ?? "",
    breakerCooldownSeconds: String(project.breakerCooldownSeconds),
    breakerCustomerMaxWindowSpendUsd:
      project.breakerCustomerMaxWindowSpendUsd ?? "",
    breakerCustomerMaxWindowRequests:
      project.breakerCustomerMaxWindowRequests?.toString() ?? "",
    breakerProjectMaxWindowSpendUsd:
      project.breakerProjectMaxWindowSpendUsd ?? "",
    breakerProjectMaxWindowRequests:
      project.breakerProjectMaxWindowRequests?.toString() ?? "",
  };
}
