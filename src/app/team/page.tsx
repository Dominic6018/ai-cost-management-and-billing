import type { Metadata } from "next";
import { db } from "@/db";
import { listOrganizationAccounts } from "@/db/accounts";
import { listAlertRecipientIds } from "@/db/alert-recipients";
import { listPendingInvitations } from "@/db/invitations";
import { USER_ROLES } from "@/db/schema";
import { requirePermission } from "@/lib/auth";
import { emailSender } from "@/lib/budget-notifications";
import {
  parseTeamStatus,
  ROLE_DESCRIPTIONS,
  TEAM_STATUS_MESSAGES,
} from "@/lib/team";
import { DashboardShell } from "../dashboard-shell";
import {
  changeRoleAction,
  createResetLinkAction,
  inviteAction,
  revokeInvitationAction,
  setAlertRecipientsAction,
} from "./actions";
import { InviteForm } from "./invite-form";
import { ResetLinkForm } from "./reset-link-form";

export const metadata: Metadata = { title: "Accounts" };

// Reads the database on every request; never prerender at build time.
export const dynamic = "force-dynamic";

const utcDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  year: "numeric",
  month: "short",
  day: "numeric",
});
const utcDateTime = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export default async function TeamPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePermission("team:manage", "/team");
  const status = parseTeamStatus((await searchParams).status);
  const message = status ? TEAM_STATUS_MESSAGES[status] : null;
  const now = new Date();
  const [accounts, invitations, alertRecipients] = await Promise.all([
    listOrganizationAccounts(db, user.organizationId, now),
    listPendingInvitations(db, user.organizationId),
    listAlertRecipientIds(db, user.organizationId),
  ]);
  const emailReady = emailSender(process.env) !== null;

  return (
    <DashboardShell user={user} current="/team">
      <div className="flex flex-col gap-2">
        <h1 className="page-title">Accounts</h1>
        <p className="max-w-2xl text-sm text-secondary">
          Everyone who can sign in to your organization. A new role applies from
          their next page, without signing them out. Each organization keeps at
          least one admin. Someone who forgot their password can get a reset
          link by email from the sign-in page, or you can make them one here.
          Invite people below, or add them with{" "}
          <code className="font-mono">npm run user -- create</code>.
        </p>
        <dl className="grid max-w-2xl gap-1 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-4">
          {USER_ROLES.map((role) => (
            <div key={role} className="contents">
              <dt className="font-medium capitalize">{role}</dt>
              <dd className="text-secondary">{ROLE_DESCRIPTIONS[role]}</dd>
            </div>
          ))}
        </dl>
      </div>

      {message && (
        <p
          role={message.tone === "error" ? "alert" : "status"}
          data-status={status}
          className={
            message.tone === "error"
              ? "banner-danger px-3 py-2 text-sm"
              : "banner-success px-3 py-2 text-sm"
          }
        >
          {message.text}
        </p>
      )}

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <thead className="border-b border-line">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">
                Email
              </th>
              <th scope="col" className="px-4 py-3 font-medium">
                Added
              </th>
              <th scope="col" className="px-4 py-3 text-right font-medium">
                Active sessions
              </th>
              <th scope="col" className="px-4 py-3 font-medium">
                Role
              </th>
              <th scope="col" className="px-4 py-3 font-medium">
                Password
              </th>
              <th scope="col" className="px-4 py-3 font-medium">
                Alert emails
              </th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((account) => (
              <tr
                key={account.id}
                className="border-b border-line last:border-0"
              >
                <td className="px-4 py-3 font-medium">
                  {account.email}
                  {account.id === user.id && (
                    <span className="ml-2 text-xs text-secondary">(you)</span>
                  )}
                </td>
                <td className="px-4 py-3 tabular-nums">
                  {utcDate.format(account.createdAt)}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {account.activeSessions}
                </td>
                <td className="px-4 py-3">
                  <form
                    action={changeRoleAction.bind(null, account.id)}
                    className="flex items-center gap-2"
                  >
                    <label htmlFor={`role-${account.id}`} className="sr-only">
                      Role for {account.email}
                    </label>
                    <select
                      id={`role-${account.id}`}
                      name="role"
                      defaultValue={account.role}
                      className="input px-2 py-1"
                    >
                      {USER_ROLES.map((role) => (
                        <option key={role} value={role}>
                          {role}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      aria-label={`Change role for ${account.email}`}
                      className="btn btn-secondary px-3 py-1"
                    >
                      Change
                    </button>
                  </form>
                </td>
                <td className="px-4 py-3 align-top">
                  <ResetLinkForm
                    action={createResetLinkAction.bind(null, account.id)}
                    email={account.email}
                  />
                </td>
                <td className="px-4 py-3">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      name="alertRecipient"
                      value={account.id}
                      form="alert-recipients"
                      defaultChecked={alertRecipients.has(account.id)}
                      data-testid="alert-recipient"
                    />
                    <span className="sr-only">
                      Send alert emails to {account.email}
                    </span>
                  </label>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <form
        id="alert-recipients"
        action={setAlertRecipientsAction}
        className="flex max-w-2xl flex-col items-start gap-2 text-sm"
      >
        <p className="text-secondary">
          The accounts checked under <strong>Alert emails</strong> get one email
          for each budget, forecast, spike, customer-limit and circuit-breaker
          alert about your organization.
          {!emailReady &&
            " Whoever runs this installation hasn't set up email yet, so none are sent until they do."}
        </p>
        <button type="submit" className="btn btn-secondary px-3 py-1">
          Save alert recipients
        </button>
      </form>

      <section
        className="flex flex-col gap-4"
        aria-labelledby="invitations-heading"
      >
        <div className="flex flex-col gap-1">
          <h2 id="invitations-heading" className="section-title">
            Invite someone
          </h2>
          <p className="max-w-2xl text-sm text-secondary">
            Creates a link that makes an account in your organization with the
            role you choose. The person opening it sets their own password.
          </p>
        </div>
        <InviteForm action={inviteAction} />
        {invitations.length > 0 && (
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <caption className="sr-only">Open invitations</caption>
              <thead className="border-b border-line">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Invited
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Role
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    By
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Link works until
                  </th>
                  <th scope="col" className="px-4 py-3">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {invitations.map((invitation) => {
                  const expired = invitation.expiresAt <= now;
                  return (
                    <tr
                      key={invitation.id}
                      className="border-b border-line last:border-0"
                    >
                      <td className="px-4 py-3 font-medium">
                        {invitation.email}
                      </td>
                      <td className="px-4 py-3">{invitation.role}</td>
                      <td className="px-4 py-3 text-secondary">
                        {invitation.invitedByLabel}
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        {expired ? (
                          <span className="text-secondary">Expired</span>
                        ) : (
                          `${utcDateTime.format(invitation.expiresAt)} UTC`
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <form
                          action={revokeInvitationAction.bind(
                            null,
                            invitation.id,
                          )}
                        >
                          <button
                            type="submit"
                            aria-label={`Revoke the invitation for ${invitation.email}`}
                            className="text-danger underline"
                          >
                            Revoke
                          </button>
                        </form>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </DashboardShell>
  );
}
