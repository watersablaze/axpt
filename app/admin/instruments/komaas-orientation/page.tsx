import { createHash } from "node:crypto";
import { notFound, redirect } from "next/navigation";
import { getSessionFromCookie } from "@/lib/auth/session";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { isAdmin } from "@/domains/auth/isAdmin";
import { PERMISSIONS } from "@/domains/auth/permissions";
import { prisma } from "@/infrastructure/db/prisma";
import { institutionalOperatorWhere } from "@/domains/institutional-access/frenchWardProfileAdministration";
import { decideInstitutionalAccessWithClient } from "@/domains/institutional-access/manageInstitutionalAccessWithClient";
import { revokeInstitutionalAccessWithClient } from "@/domains/institutional-access/consumeInstitutionalAccessWithClient";
import { KOMAAS_ORIENTATION_EDITION_01, KOMAAS_ORIENTATION_PATH } from "@/domains/institutional-access/komaasOrientationEdition01";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const adminPath = "/admin/instruments/komaas-orientation";
const { scope, resourceReference, resourceVersion } = KOMAAS_ORIENTATION_EDITION_01;
const resource = { scope, resourceReference, resourceVersion };
const notices: Record<string, string> = {
  granted: "Edition 01 viewing access granted.",
  unconfirmed: "Access change not confirmed. Check the access register before retrying.",
  invalid: "Provide an existing AXPT account's exact email and a valid duration.",
  decided: "A decision already exists for this person and edition. Check the register.",
  revoked: "Edition 01 viewing access revoked.",
};

async function requireOperator() {
  const session = await getSessionFromCookie();
  const actor = await getPrincipal();
  if (!session?.persistedSessionId || !actor ||
      actor.userId !== session.userId || actor.sessionId !== session.persistedSessionId ||
      !isAdmin(actor) || !actor.permissions.includes(PERMISSIONS.INSTITUTIONAL_ACCESS_MANAGE)) notFound();
  const where = institutionalOperatorWhere(actor, false);
  if (!where || !await prisma.user.findFirst({ where, select: { id: true } })) notFound();
  return actor;
}

function field(form: FormData, key: string) {
  const item = form.get(key);
  return typeof item === "string" ? item.trim() : "";
}
function finish(status: keyof typeof notices): never {
  redirect(adminPath + "?status=" + status);
}

async function issue(form: FormData) {
  "use server";
  const actor = await requireOperator();
  const email = field(form, "email").toLowerCase();
  const days = Number(field(form, "days"));
  const reason = field(form, "reason");
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !Number.isInteger(days) || days < 1 || days > 30 ||
      !reason || reason.length > 1000) finish("invalid");

  let outcome: keyof typeof notices = "unconfirmed";
  try {
    // Existing identities only. Never create a person or alter their standing.
    const matches = await prisma.user.findMany({
      where: { email: { equals: email, mode: "insensitive" } },
      select: { id: true, email: true, displayName: true },
      take: 2,
    });
    const recipient = matches.length === 1 && matches[0].email === email ? matches[0] : null;
    if (!recipient) {
      outcome = "invalid";
    } else {
      // One deliberate grant decision per canonical identity and edition.
      // The accepted manager serializes the PENDING decision and persists audit events.
      const requestId = "komaas-orientation-ed01-" +
        createHash("sha256").update(recipient.id).digest("hex");
      const request = await prisma.institutionalAccessRequest.upsert({
        where: { id: requestId },
        update: {},
        create: {
          id: requestId, ...resource,
          requesterEmail: email,
          requesterName: recipient.displayName?.trim().slice(0, 191) || email,
          institutionalAffiliation: "AXPT internal orientation",
          requesterCapacity: "Individually designated reader",
          purpose: "Read Consortium Network Orientation Edition 01",
          events: { create: { type: "REQUESTED", actorUserId: actor.userId } },
        },
        select: {
          status: true, requesterEmail: true, scope: true,
          resourceReference: true, resourceVersion: true,
        },
      });
      if (request.status !== "PENDING" || request.requesterEmail !== email ||
          request.scope !== scope || request.resourceReference !== resourceReference ||
          request.resourceVersion !== resourceVersion) {
        outcome = "decided";
      } else {
        await decideInstitutionalAccessWithClient({
          client: prisma, actor, requestId,
          decision: "APPROVED", reason,
          recipientUserId: recipient.id,
          provisionRecipient: false,
          expiresAt: new Date(Date.now() + days * 86_400_000),
          expectedResource: resource,
        });
        outcome = "granted";
      }
    }
  } catch {
    outcome = "unconfirmed";
  }
  finish(outcome);
}

async function revoke(form: FormData) {
  "use server";
  const actor = await requireOperator();
  const id = field(form, "grantId");
  const reason = field(form, "reason");
  if (!id || id.length > 191 || !reason || reason.length > 1000) finish("invalid");
  let outcome: keyof typeof notices = "unconfirmed";
  try {
    const grant = await prisma.institutionalAccessGrant.findFirst({
      where: { id, ...resource }, select: { id: true },
    });
    if (grant) {
      await revokeInstitutionalAccessWithClient({
        client: prisma, actor, grantId: grant.id, reason,
        expectedScope: scope,
      });
      outcome = "revoked";
    }
  } catch {
    outcome = "unconfirmed";
  }
  finish(outcome);
}

export default async function InternalOrientationAdministration({ searchParams }: {
  searchParams: Promise<{ status?: string }>;
}) {
  await requireOperator();
  const [{ status }, grants] = await Promise.all([
    searchParams,
    prisma.institutionalAccessGrant.findMany({
      where: resource,
      orderBy: [{ issuedAt: "desc" }, { id: "desc" }],
      select: { id: true, recipientEmail: true, expiresAt: true, revokedAt: true },
    }),
  ]);
  return <main className="mx-auto max-w-4xl space-y-6 p-6">
    <header>
      <h1 className="text-2xl font-semibold">Consortium Network Orientation · Edition 01</h1>
      <p>Individual viewing access only. This does not confer Chamber, administrative or commercial authority.</p>
      <p>Reader location: {KOMAAS_ORIENTATION_PATH}</p>
    </header>
    {typeof status === "string" && Object.hasOwn(notices, status) &&
      <p role="status">{notices[status]}</p>}
    <section aria-label="Grant viewing access">
      <h2 className="text-lg font-semibold">Grant viewing access</h2>
      <form action={issue} className="grid gap-3 max-w-lg">
        <label>Existing AXPT sign-in email
          <input className="block w-full rounded border p-2 text-black" type="email" name="email" maxLength={254} required />
        </label>
        <label>Access duration in days
          <input className="block w-full rounded border p-2 text-black" type="number" name="days" min={1} max={30} defaultValue={7} required />
        </label>
        <label>Authorization reason
          <input className="block w-full rounded border p-2 text-black" name="reason" maxLength={1000} required />
        </label>
        <button className="rounded border px-4 py-2" type="submit">Grant Edition 01 viewing access</button>
      </form>
    </section>
    <section aria-label="Viewing access register">
      <h2 className="text-lg font-semibold">Viewing access register</h2>
      {grants.length === 0 ? <p>No viewing access granted.</p> :
        <ul className="space-y-4">{grants.map(grant => {
          const active = !grant.revokedAt && grant.expiresAt > new Date();
          return <li className="rounded border p-3" key={grant.id}>
            <p>{grant.recipientEmail} · {grant.revokedAt ? "Revoked" : active ? "Active" : "Expired"}</p>
            <p>Expires {grant.expiresAt.toISOString()}</p>
            {active && <form action={revoke} className="grid gap-2 max-w-lg">
              <input name="grantId" type="hidden" value={grant.id} />
              <label>Revocation reason
                <input className="block w-full rounded border p-2 text-black" name="reason" maxLength={1000} required />
              </label>
              <button className="rounded border px-4 py-2" type="submit">Revoke viewing access</button>
            </form>}
          </li>;
        })}</ul>}
    </section>
  </main>;
}
