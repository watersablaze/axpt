import Link from "next/link";
import { notFound } from "next/navigation";
import { atelierPrisma as prisma } from "@/domains/instruments/atelier/db";
import { editionResource, getEdition, isIssued } from "@/domains/instruments/atelier/commands";
import { atelierEditionNumber, atelierPresentationPreview, atelierRegister, atelierWorkspace } from "@/domains/instruments/atelier/paths";
import { requireAtelierOperator } from "../operator";
import { grant, issue, renew, revoke } from "./actions";
import styles from "../atelier.module.css";

const messages: Record<string, string> = {
  issue: "Issuance failed. Confirm the PDF was admitted and enter the institutional authorization reference.",
  issued: "Edition issued.", grant: "Access could not be granted. Check the reviewer particulars and existing grant history.",
  granted: "Reviewer access granted. Send the invitation separately below.",
  revoke: "Revocation failed. Check the reason and current grant.", revoked: "Reviewer access revoked.",
  renew: "Renewal failed. Select a duration that extends the current active grant.", renewed: "Reviewer access extended.",
  ACCEPTED: "The email provider accepted the invitation.", FAILED: "The email provider rejected the invitation.",
  BLOCKED: "The invitation was not sent because the grant changed.",
  DELIVERY_UNKNOWN: "The invitation outcome is unknown. Check the provider before retrying.",
  SENDING: "A dispatch attempt is still recorded as in progress.",
  "send-confirmation": "Dispatch requires explicit confirmation. Review the invitation again.",
  "send-draft": "Dispatch stopped before sending. Review the correspondence fields.",
  "send-authorization": "Dispatch stopped before sending. Verify the issued edition and active reviewer grant.",
  "send-transport-config": "Dispatch stopped before sending. The institutional sender or transport is unavailable.",
  "send-encryption": "Dispatch stopped before sending. Correspondence encryption is unavailable.",
  "send-claim": "Dispatch stopped before sending. The delivery claim could not be established. Check the recorded attempts before retrying.",
  "send-grant-recheck": "Dispatch stopped before sending. A delivery claim may be open. Reconcile it before retrying.",
  "send-provider": "The provider outcome could not be confirmed. Reconcile the recorded attempt before retrying.",
  "send-outcome": "The final delivery record could not be completed. Reconcile the provider and recorded attempt before retrying.",
};

export default async function InstrumentWorkspace({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ status?: string; edition?: string }>;
}) {
  await requireAtelierOperator();
  const [{ id }, { status, edition: requestedEdition }] = await Promise.all([params, searchParams]);
  const number = atelierEditionNumber(requestedEdition);
  if (!number) notFound();
  const edition = await getEdition(prisma, id, number);
  if (!edition) notFound();
  const { instrument, origin, document } = edition;
  const issued = isIssued(edition);
  const grants = await prisma.institutionalAccessGrant.findMany({
    where: editionResource(id, number), orderBy: { issuedAt: "desc" },
  });
  const deliveries = grants.length ? await prisma.profileAccessNoticeDelivery.findMany({
    where: { grantId: { in: grants.map(record => record.id) } }, orderBy: { attemptedAt: "desc" },
    select: { grantId: true, status: true },
  }) : [];
  const now = new Date();


  const representation = edition.publication?.mode ?? "DOCUMENTARY";
  return (
    <main className={styles.workspace}>
      <Link href={atelierRegister}>Instrument Register</Link>
      <h1>{instrument.title}</h1>
      <p>{instrument.reference} · Edition {String(number).padStart(2, "0")} · {edition.version.status}</p>
      <p>Institutional origin · {origin.displayName}</p>
      {status && Object.hasOwn(messages, status) && <p role="status">{messages[status]}</p>}
      <section>
        <h2>Native publication</h2>
        <p>{representation === "NATIVE" ? "Native" : representation === "HYBRID" ? "Hybrid" : "Documentary"} · {issued ? "Issued · Reviewer access available" : edition.version.status === "DRAFT" ? "Draft · Prepare and preview before issuing" : edition.version.status}</p>
        {(edition.publication || document) && <Link href={atelierPresentationPreview(id, number)}>Open full-page recipient preview</Link>}
        {(edition.version.status === "DRAFT" || edition.publication) &&
          <Link href={atelierWorkspace(id, number, "/compose")}>{issued ? "Review native publication" : "Compose and preview"}</Link>}
      </section>
      <section>
        <h2>Edition document</h2>
        <p>{representation === "NATIVE" ? "No PDF required for this native edition." : document ? "PDF admitted" : edition.version.status === "DRAFT" ? "Admit the edition PDF before issuance." : "No PDF is available for this edition."}</p>
        {edition.publication?.mode !== "NATIVE" &&
          <Link href={atelierWorkspace(id, number, "/preview")}>{document ? "Review admitted PDF" : "Select and preview PDF"}</Link>}
        {document && !edition.publication && edition.version.status === "DRAFT" && (
          <form action={issue.bind(null, id, number)} className={styles.fields}>
            <label>Institutional authorization reference <input name="basis" maxLength={500} required /></label>
            <button type="submit">Issue Edition {String(number).padStart(2, "0")}</button>
          </form>
        )}
      </section>
      {issued && (
        <section>
          <h2>Reviewer access</h2>
          <form action={grant.bind(null, id, number)} className={styles.fields}>
            <label>Reviewer name <input name="name" maxLength={191} required /></label>
            <label>AXPT sign-in email <input name="email" type="email" maxLength={254} required /></label>
            <label>Reviewer institution <input name="institution" maxLength={191} required /></label>
            <label>Access duration (days) <input name="days" type="number" min={1} max={30} defaultValue={7} required /></label>
            <button type="submit">Grant or reissue access</button>
          </form>
        </section>
      )}
      {grants.length > 0 && (
        <section>
          <h2>Access and invitations</h2>
          <ul>{grants.map(record => {
            const active = !record.revokedAt && record.expiresAt > now;
            const delivery = deliveries.find(item => item.grantId === record.id);
            return (
              <li key={record.id}>
                <p>{record.recipientEmail} · {record.revokedAt ? "Revoked" : active ? "Active until " + record.expiresAt.toISOString() : "Expired"}</p>
                {delivery && <p>Last invitation outcome · {delivery.status}</p>}
                {active && issued && (
                  <div className={styles.fields}>
                    {delivery?.status === "SENDING" || delivery?.status === "DELIVERY_UNKNOWN" ? (
                      <p>Resolve the previous delivery outcome before preparing another invitation.</p>
                    ) : <Link href={atelierWorkspace(id, number, "/invitation/" + record.id)}>Prepare invitation</Link>}
                    <form action={renew.bind(null, id, number, record.id)}>
                      <label>New duration from today (days) <input name="days" type="number" min={1} max={30} defaultValue={14} required /></label>
                      <button type="submit">Renew access</button>
                    </form>
                    <form action={revoke.bind(null, id, number, record.id)}>
                      <label>Revocation reason <input name="reason" maxLength={500} required /></label>
                      <button type="submit">Revoke access</button>
                    </form>
                  </div>
                )}
              </li>
            );
          })}</ul>
        </section>
      )}
    </main>
  );
}
