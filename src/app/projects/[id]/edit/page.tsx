import type { Metadata } from "next";
import { DashboardShell } from "../../../dashboard-shell";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { getProject } from "@/db/projects";
import { organizationScope } from "@/db/scope";
import { requirePermission } from "@/lib/auth";
import { breakerFormValues } from "@/lib/breaker-form";
import { saveBreakerAction, updateProjectAction } from "../../actions";
import { BreakerForm } from "../../breaker-form";
import { ProjectForm } from "../../project-form";

export const metadata: Metadata = {
  title: "Edit project",
};

export const dynamic = "force-dynamic";

export default async function EditProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requirePermission(
    "projects:manage",
    `/projects/${id}/edit`,
  );
  const project = await getProject(db, organizationScope(user), id);
  if (!project) notFound();

  return (
    <DashboardShell user={user} current="/projects">
      <div className="flex max-w-3xl flex-col gap-8">
        <h1 className="page-title">Edit {project.name}</h1>
        <ProjectForm
          action={updateProjectAction.bind(null, project.id)}
          initialValues={{
            name: project.name,
            slug: project.slug,
            monthlyBudgetUsd: project.monthlyBudgetUsd ?? "",
            runBudgetUsd: project.runBudgetUsd ?? "",
            runMaxSteps: project.runMaxSteps?.toString() ?? "",
            runMaxSeconds: project.runMaxSeconds?.toString() ?? "",
          }}
          submitLabel="Save changes"
        />
        <section
          aria-labelledby="breaker-heading"
          className="flex flex-col gap-3 border-t border-line pt-8"
        >
          <h2 id="breaker-heading" className="text-lg font-semibold">
            Circuit breaker
          </h2>
          <p className="max-w-2xl text-sm text-secondary">
            Stops spending that suddenly runs away, before the budgets are gone.
            It judges each reservation in the narrowest scope it names: the run,
            else the customer, else the whole project, so one runaway agent or
            customer doesn&apos;t stop the others. Past a limit it opens and
            refuses that scope&apos;s reservations with{" "}
            <code>circuit_open</code> for the cooldown, then lets one probe
            through at a time, held to the same limits, and closes once a probe
            has finished within them. Calls that don&apos;t reserve first
            aren&apos;t stopped. Start with monitor to see what it would do.
          </p>
          <BreakerForm
            action={saveBreakerAction.bind(null, project.id)}
            initialValues={breakerFormValues(project)}
          />
        </section>
      </div>
    </DashboardShell>
  );
}
