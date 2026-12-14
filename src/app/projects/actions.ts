"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { audited, userActor } from "@/db/audit";
import { createProject, getProject, updateProject } from "@/db/projects";
import { resetBreaker, saveBreakerSettings } from "@/db/circuit-breakers";
import { resumeRun } from "@/db/run-stops";
import { organizationScope } from "@/db/scope";
import { projectCreatedEntry, projectUpdatedEntry } from "@/lib/audit";
import { requirePermission } from "@/lib/auth";
import {
  BREAKER_FIELDS,
  breakerFormValues,
  parseBreakerForm,
  type BreakerFormState,
} from "@/lib/breaker-form";
import type { ProjectFormState } from "@/lib/projects";
import { submitProjectForm } from "./submit";

// Server actions can be called from any route, so each one checks the
// session and role itself rather than relying on the page with the form.

export async function createProjectAction(
  _previous: ProjectFormState | undefined,
  formData: FormData,
): Promise<ProjectFormState> {
  const user = await requirePermission("projects:manage");
  const result = await submitProjectForm(formData, (values) =>
    audited(db, userActor(user), async (tx) => {
      // The account's organization, never one sent by the form.
      const saved = await createProject(tx, {
        ...values,
        organizationId: user.organizationId,
      });
      return {
        result: saved,
        entry: saved.ok ? projectCreatedEntry(saved.project) : null,
      };
    }),
  );
  if (!result.ok) return result.state;

  revalidatePath("/projects");
  redirect("/projects");
}

export async function updateProjectAction(
  id: string,
  _previous: ProjectFormState | undefined,
  formData: FormData,
): Promise<ProjectFormState> {
  const user = await requirePermission("projects:manage");
  const result = await submitProjectForm(formData, (values) =>
    audited(db, userActor(user), async (tx) => {
      const scope = organizationScope(user);
      const before = await getProject(tx, scope, id);
      if (!before) {
        return {
          result: { ok: false, error: "not_found" } as const,
          entry: null,
        };
      }
      const saved = await updateProject(tx, scope, id, values);
      return {
        result: saved,
        entry: saved.ok ? projectUpdatedEntry(before, saved.project) : null,
      };
    }),
  );
  if (!result.ok) return result.state;

  revalidatePath("/projects");
  redirect("/projects");
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Resumes a stopped run, from the Stopped runs list on /projects. */
export async function resumeRunAction(formData: FormData): Promise<void> {
  const user = await requirePermission("projects:manage");
  const stopId = formData.get("stopId");
  // Anything but a UUID can't match a stop; skip the query.
  if (typeof stopId === "string" && UUID.test(stopId)) {
    await resumeRun(db, userActor(user), organizationScope(user), stopId);
  }
  revalidatePath("/projects");
}

/** Saves a project's circuit breaker settings, from its edit page. */
export async function saveBreakerAction(
  projectId: string,
  _previous: BreakerFormState | undefined,
  formData: FormData,
): Promise<BreakerFormState> {
  const user = await requirePermission("projects:manage");
  const parsed = parseBreakerForm(formData);
  if (!parsed.ok) return parsed.state;
  const saved = await saveBreakerSettings(
    db,
    userActor(user),
    organizationScope(user),
    projectId,
    parsed.values,
  );
  if (!saved.ok) {
    return {
      values: breakerFormValuesFrom(formData),
      fieldErrors: {},
      formError: "This project no longer exists",
    };
  }
  revalidatePath("/projects");
  return {
    values: breakerFormValues(saved.project),
    fieldErrors: {},
    saved: true,
  };
}

/** Closes an open circuit breaker by hand, from /projects. */
export async function resetBreakerAction(formData: FormData): Promise<void> {
  const user = await requirePermission("projects:manage");
  const breakerId = formData.get("breakerId");
  if (typeof breakerId === "string" && UUID.test(breakerId)) {
    await resetBreaker(db, userActor(user), organizationScope(user), breakerId);
  }
  revalidatePath("/projects");
}

function breakerFormValuesFrom(formData: FormData): BreakerFormState["values"] {
  return Object.fromEntries(
    BREAKER_FIELDS.map((name) => {
      const value = formData.get(name);
      return [name, typeof value === "string" ? value : ""];
    }),
  ) as BreakerFormState["values"];
}
