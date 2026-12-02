import JvcReview from "../../../french-ward/jvc/edition-01/JvcReview";
import CopyInvitation from "./CopyInvitation";
import styles from "./admin.module.css";
import { createHash } from "node:crypto";
import { notFound, redirect } from "next/navigation";

import { getPrincipal } from "@/domains/auth/getPrincipal";
import { isAdmin } from "@/domains/auth/isAdmin";
import { PERMISSIONS } from "@/domains/auth/permissions";
import { revokeInstitutionalAccessWithClient } from "@/domains/institutional-access/consumeInstitutionalAccessWithClient";
import { JVC_EDITION_01, JVC_LOGIN_PATH } from "@/domains/institutional-access/jvcEdition01";
import { admitJvcPdf, readJvcPdf } from "@/domains/institutional-access/jvcEdition01Document";
import { decideInstitutionalAccessWithClient } from "@/domains/institutional-access/manageInstitutionalAccessWithClient";
import { prisma } from "@/infrastructure/db/prisma";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const path = "/admin/instruments/jvc";
const { scope, resourceReference, resourceVersion } = JVC_EDITION_01;
const resource = { scope, resourceReference, resourceVersion };
const parties = ["Northbridge Holdings Company", "Tracy McCarmichael", "French-Ward, Inc."];

const notices: Record<string, string> = {
  admitted: "Edition 01 is available in private storage.",
  upload: "Admission failed. Use the approved PDF (up to 900 KiB). An admitted edition cannot be overwritten.",
  invalid: "Enter a reviewer name, exact sign-in email, party and access duration.",
  missing: "Admit the approved PDF before granting review access.",
  granted: "Access is active. Send the sign-in link to the designated reviewer.",
  duplicate: "A decision already exists for this reviewer and edition. Check the access list below.",
  grant: "Access could not be issued. Check the account email and retry if the request is pending.",
  revoked: "Access revoked.",
  revoke: "Access could not be revoked. Refresh the list and retry.",
};

async function requireOperator() {
  const principal = await getPrincipal();
  if (!principal || !isAdmin(principal) ||
      !principal.permissions.includes(PERMISSIONS.INSTITUTIONAL_ACCESS_MANAGE)) notFound();
  return principal;
}

function field(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function finish(status: keyof typeof notices): never {
  redirect(path + "?status=" + status);
}

async function admit(form: FormData) {
  "use server";
  await requireOperator();
  const file = form.get("pdf");
  let admitted = false;
  try {
    admitted = file instanceof File && await admitJvcPdf(file);
  } catch {
    finish("upload");
  }
  finish(admitted ? "admitted" : "upload");
}

async function issue(form: FormData) {
  "use server";
  const actor = await requireOperator();
  const name = field(form, "name");
  const email = field(form, "email").toLowerCase();
  const party = field(form, "party");
  const days = Number(field(form, "days"));
  if (!name || name.length > 191 || email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !parties.includes(party) ||
      !Number.isInteger(days) || days < 1 || days > 30) finish("invalid");

  const pdf = await readJvcPdf().catch(() => null);
  if (!pdf) finish("missing");

  // A stable request gives retries one decision and one revocable grant per reviewer.
  const requestId = "jvc-ed01-" + createHash("sha256").update(email).digest("hex");
  let status = "granted";
  try {
    const request = await prisma.institutionalAccessRequest.upsert({
      where: { id: requestId },
      update: {},
      create: {
        id: requestId,
        ...resource,
        requesterEmail: email,
        requesterName: name,
        institutionalAffiliation: party,
        requesterCapacity: "Designated reviewer",
        purpose: "JVC Edition 01 commercial deliberation",
        events: { create: { type: "REQUESTED" } },
      },
      select: { status: true, requesterName: true, institutionalAffiliation: true },
    });
    if (request.status !== "PENDING" || request.requesterName !== name ||
        request.institutionalAffiliation !== party) {
      status = "duplicate";
    } else {
      await decideInstitutionalAccessWithClient({
        client: prisma,
        actor,
        requestId,
        decision: "APPROVED",
        reason: "Designated reviewer for JVC Edition 01",
        expiresAt: new Date(Date.now() + days * 86_400_000),
        provisionRecipient: true,
        expectedResource: resource,
      });
    }
  } catch {
    status = "grant";
  }
  finish(status);
}

async function revoke(form: FormData) {
  "use server";
  const actor = await requireOperator();
  const id = field(form, "grantId");
  const reason = field(form, "reason");
  if (!id || id.length > 191 || !reason || reason.length > 3000) finish("revoke");
  try {
    const grant = await prisma.institutionalAccessGrant.findFirst({
      where: { id, ...resource },
      select: { id: true },
    });
    if (!grant) throw new Error("Grant not found");
    await revokeInstitutionalAccessWithClient({ client: prisma, actor, grantId: grant.id, reason });
  } catch {
    finish("revoke");
  }
  finish("revoked");
}

export default async function JvcAdministration({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  await requireOperator();
  const [{ status }, pdf, grants] = await Promise.all([
    searchParams,
    readJvcPdf().catch(() => undefined),
    prisma.institutionalAccessGrant.findMany({
      where: resource,
      orderBy: { issuedAt: "desc" },
      select: { id: true, recipientEmail: true, expiresAt: true, revokedAt: true },
    }),
  ]);

  return (
    <main className={styles.workspace}>
      <header className={styles.heading}>
        <h1>JVC · Edition 01</h1>
        <p>Partner review administration</p>
      </header>
      {typeof status === "string" && Object.hasOwn(notices, status) && (
        <p role="status" className={styles.notice}>{notices[status]}</p>
      )}

      <section className={styles.panel} aria-labelledby="admission">
        <h2 id="admission">Document admission</h2>
        {pdf ? <p>Edition 01 is admitted.</p> : (
          <form action={admit} className={styles.admission}>
            {pdf === undefined && <p>Private storage could not be verified.</p>}
            <label>Approved PDF <span className={styles.hint}>(up to 900 KiB)</span>
              <input name="pdf" type="file" accept="application/pdf" required />
            </label>
            <button className={styles.primary} type="submit">Admit Edition 01</button>
          </form>
        )}
        <details className={styles.preview}>
          <summary>Preview recipient presentation</summary>
          <JvcReview />
        </details>
      </section>

      <section className={styles.panel} aria-labelledby="access">
        <h2 id="access">Recipient access</h2>
        {!pdf && <p>Admit the approved PDF to enable reviewer grants.</p>}
        <form action={issue} className={styles.fields}>
          <label>Party
            <select name="party" required>{parties.map(party => <option key={party}>{party}</option>)}</select>
          </label>
          <label>Reviewer name <input name="name" maxLength={191} required /></label>
          <label>AXPT sign-in email <input name="email" type="email" maxLength={254} required /></label>
          <label>Access duration (days) <input name="days" type="number" min={1} max={30} defaultValue={7} required /></label>
          <button className={styles.primary} type="submit" disabled={!pdf}>Grant review access</button>
        </form>
        {grants.length > 0 && (
          <ul className={styles.grants}>
            {grants.map(grant => (
              <li key={grant.id}>
                <p><strong>{grant.recipientEmail}</strong> · {grant.revokedAt ? "Revoked" : grant.expiresAt <= new Date()
                  ? "Expired" : "Expires " + grant.expiresAt.toISOString()}</p>
                {!grant.revokedAt && grant.expiresAt > new Date() && (
                  <form action={revoke} className={styles.admission}>
                    <input type="hidden" name="grantId" value={grant.id} />
                    <label>Revocation reason <input name="reason" maxLength={3000} required /></label>
                    <button className={styles.danger} type="submit">Revoke access</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={styles.panel} aria-labelledby="invitation">
        <h2 id="invitation">Invitation distribution</h2>
        <p>Send the link after issuing access. Reviewers sign in with the email on their grant.</p>
        <CopyInvitation url={"https://www.axpt.io" + JVC_LOGIN_PATH} />
      </section>
    </main>
  );
}
