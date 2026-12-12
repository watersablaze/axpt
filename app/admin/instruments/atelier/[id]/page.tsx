import ArtifactAdmission from "./artifacts/ArtifactAdmission";
import { artifactApprovalDigest, listEditionArtifacts } from "@/domains/instruments/studio-room/artifactBindings";
import Link from "next/link";
import WorkspaceNavigation from "./WorkspaceNavigation";
import { notFound } from "next/navigation";
import { atelierPrisma as prisma } from "@/domains/instruments/atelier/db";
import { editionResource, getEdition, isEditableEdition, isIssued, readyToIssue } from "@/domains/instruments/atelier/commands";
import { atelierEditionNumber, atelierPresentationPreview, atelierWorkspace } from "@/domains/instruments/atelier/paths";
import { requireAtelierOperator } from "../operator";
import { grant, issue, prepareEdition, renew, revoke } from "./actions";
import styles from "../atelier.module.css";

const messages: Record<string, string> = {
  "edition-draft-ready": "Subsequent edition draft prepared.",
  "edition-draft-error": "Draft could not be prepared. Confirm this is the current issued edition and check for an existing draft.",
  issue: "Issuance failed. Confirm the edition is ready and enter the institutional authorization reference.",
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
  const artifacts = await listEditionArtifacts(prisma, edition.version.id);
  const artifactDigest = artifactApprovalDigest(artifacts);
  const { instrument, origin, document } = edition;
  const issued = isIssued(edition);
  const [editions, grants] = await Promise.all([
    prisma.instrumentVersion.findMany({
      where: { instrumentId: instrument.id },
      orderBy: { number: "desc" },
      select: { number: true, status: true },
    }),
    prisma.institutionalAccessGrant.findMany({
      where: editionResource(id, number), orderBy: { issuedAt: "desc" },
    }),
  ]);
  const deliveries = grants.length ? await prisma.profileAccessNoticeDelivery.findMany({
    where: { grantId: { in: grants.map(record => record.id) } }, orderBy: [{ attemptedAt: "desc" }, { id: "desc" }],
    select: { id: true, grantId: true, status: true, attemptedAt: true },
  }) : [];
  const now = new Date();

  const representation = edition.publication?.mode ?? "DOCUMENTARY";
  const draft = edition.version.status === "DRAFT";
  const canAdmitOrIssue = isEditableEdition(edition);
  const canPrepare = issued && number === instrument.currentVersion && !editions.some(version => version.status === "DRAFT");
  const nextAction = issued ? "Manage reviewer access and invitations."
    : !canAdmitOrIssue ? "Review the edition and its circulation history."
    : representation === "DOCUMENTARY" && !document ? "Start native composition or admit an edition PDF."
    : representation === "HYBRID" && !document ? "Admit the supporting PDF, then save the composition to bind it."
    : edition.publication && !readyToIssue(edition) ? "Save the composition to bind the admitted supporting PDF."
    : "Preview the edition before authorizing issuance.";
  return (
    <main className={styles.workspace}>
      <WorkspaceNavigation id={id} edition={number} overview />
      <h1>{instrument.title}</h1>
      <p>{instrument.reference} · Edition {String(number).padStart(2, "0")} · {edition.version.status}</p>
      <p>Institutional origin · {origin.displayName}</p>
      <nav className={styles.workspaceNav} aria-label="Instrument editions">
        {editions.map(version => (
          <Link key={version.number} href={atelierWorkspace(id, version.number)}
            aria-current={version.number === number ? "page" : undefined}>
            Edition {version.number} · {version.status.toLowerCase()}{version.number === instrument.currentVersion ? " · current" : ""}
          </Link>
        ))}
      </nav>
      {canPrepare && (
        <form action={prepareEdition.bind(null, id, number)}>
          <button type="submit">Prepare subsequent edition</button>
        </form>
      )}
      <p><strong>Next action</strong> · {nextAction}</p>
      {status && Object.hasOwn(messages, status) && <p role="status">{messages[status]}</p>}
      <section id="publication">
        <h2>Edition publication</h2>
        <p>{representation === "NATIVE" ? "Native" : representation === "HYBRID" ? "Hybrid" : "Documentary"} · {issued ? "Issued · Reviewer access available" : draft ? "Draft" : edition.version.status}</p>
        {(edition.publication || document) && <Link href={atelierPresentationPreview(id, number)}>Open full-page recipient preview</Link>}
        {(draft || edition.publication) &&
          <Link href={atelierWorkspace(id, number, "/compose")}>{draft ? "Compose and preview" : "Review composition"}</Link>}
      </section>
      <section>
        <h2>Edition document</h2>
        <p>{representation === "NATIVE" ? "No PDF required for this native edition." : document ? "PDF admitted" : canAdmitOrIssue ? "A PDF is required for documentary and hybrid issuance." : "No PDF is available for this edition."}</p>
        {representation !== "NATIVE" && (document || canAdmitOrIssue) &&
          <Link href={atelierWorkspace(id, number, "/preview")}>{document ? "Review admitted PDF" : "Select and preview PDF"}</Link>}
        {document && !edition.publication && canAdmitOrIssue && (
          <form action={issue.bind(null, id, number)} className={styles.fields}>
            <input type="hidden" name="artifactDigest" value={artifactDigest} />
            <input type="hidden" name="documentHash" value={document.contentHash ?? ""} />
            <label>Institutional authorization reference <input name="basis" maxLength={500} required /></label>
            <button type="submit">Issue Edition {String(number).padStart(2, "0")}</button>
          </form>
        )}
      </section>
      <section id="supporting-artifacts">
        <h2>Supporting files</h2>
        {artifacts.length > 0 && <ul>{artifacts.map(item => <li key={item.id}>
          <Link href={atelierWorkspace(id, number, "/artifacts/" + item.id)} target="_blank" rel="noopener noreferrer">{item.label}</Link>
          {" · "}{item.byteLength.toLocaleString()} bytes{" · "}{item.sealedAt ? "Sealed" : "Admitted"}
          <br /><code>{item.sha256}</code>
        </li>)}</ul>}
        {canAdmitOrIssue && <ArtifactAdmission endpoint={`/admin/instruments/atelier/${id}/artifacts?edition=${number}`} versionId={edition.version.id} />}
      </section>
      <section id="circulation">
        <h2>Recipient authorization and correspondence</h2>
        {issued && (
          <>
            <h3>Grant reviewer access</h3>
            <form action={grant.bind(null, id, number)} className={styles.fields}>
              <label>Reviewer name <input name="name" maxLength={191} required /></label>
              <label>AXPT sign-in email <input name="email" type="email" maxLength={254} required /></label>
              <label>Reviewer institution <input name="institution" maxLength={191} required /></label>
              <label>Access duration (days) <input name="days" type="number" min={1} max={30} defaultValue={7} required /></label>
              <button type="submit">Grant or reissue access</button>
            </form>
          </>
        )}
        <h3>Edition history</h3>
        {!grants.length && <p>No reviewer authorizations for this edition.</p>}
        {grants.length > 0 && (
          <ul>{grants.map(record => {
            const active = !record.revokedAt && record.expiresAt > now;
            const attempts = deliveries.filter(item => item.grantId === record.id);
            const delivery = attempts[0];
            return (
              <li key={record.id}>
                <p>{record.recipientEmail} · {record.revokedAt ? "Revoked" : active ? "Active until " + record.expiresAt.toISOString() : "Expired"}</p>
                <p>Granted · {record.issuedAt.toISOString()}{record.revokedAt ? " · Revoked " + record.revokedAt.toISOString() : ""}</p>
                {attempts.length > 0 ? <details>
                  <summary>Invitation attempts ({attempts.length}) · Latest {attempts[0].status}</summary>
                  <ul>{attempts.map(attempt => (
                    <li key={attempt.id}><time dateTime={attempt.attemptedAt.toISOString()}>{attempt.attemptedAt.toISOString()}</time> · {attempt.status}</li>
                  ))}</ul>
                </details> : <p>No invitation attempts recorded.</p>}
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
        )}
      </section>
    </main>
  );
}
