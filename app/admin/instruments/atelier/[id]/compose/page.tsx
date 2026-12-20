import { artifactApprovalDigest, listEditionArtifacts } from "@/domains/instruments/studio-room/artifactBindings";
import WorkspaceNavigation from "../WorkspaceNavigation";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { atelierPrisma as prisma } from "@/domains/instruments/atelier/db";
import { getEdition, isEditableEdition, readyToIssue } from "@/domains/instruments/atelier/commands";
import { readNativePayload } from "@/domains/instruments/atelier/nativeContent";
import { atelierEditionNumber, atelierPresentationPreview, atelierRegister, atelierWorkspace } from "@/domains/instruments/atelier/paths";
import { field, requireAtelierOperator } from "../../operator";
import { issue, saveComposition } from "../actions";
import styles from "../../atelier.module.css";
import canvas from "./canvas.module.css";
import HistoricalRevisions from "./HistoricalRevisions";
import { draftRecoveryBinding } from "@/domains/instruments/atelier/draftRecoveryBinding";
import Composer, { RecipientReviewLink } from "./Composer";

import { grantPreliminaryReview, listPreliminaryReviews, revokePreliminaryReview } from "@/domains/instruments/atelier/preliminaryReview";
import { preliminaryReviewPath } from "@/domains/instruments/atelier/paths";

export const dynamic = "force-dynamic";

async function authorizeReview(id: string, edition: number, revision: number, digest: string, form: FormData) {
  "use server";
  const actor = await requireAtelierOperator();
  await grantPreliminaryReview(id, edition, actor, {
    revision, digest, email: field(form, "email"), name: field(form, "name"),
    institution: field(form, "institution"), days: Number(field(form, "days")), agreement: field(form, "agreement") || undefined,
  });
  redirect(atelierWorkspace(id, edition, "/compose") + "&territory=review");
}

async function revokeReview(id: string, edition: number, grantId: string, form: FormData) {
  "use server";
  await revokePreliminaryReview(id, grantId, await requireAtelierOperator(), field(form, "reason"));
  redirect(atelierWorkspace(id, edition, "/compose") + "&territory=review");
}

export default async function ComposePage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ edition?: string; status?: string; territory?: string }>;
}) {
  const actor = await requireAtelierOperator();
  const [{ id }, { edition: requested, status, territory }] = await Promise.all([params, searchParams]);
  const number = atelierEditionNumber(requested);
  if (!number) notFound();
  const edition = await getEdition(prisma, id, number);
  if (!edition) notFound();
  const artifacts = await listEditionArtifacts(prisma, edition.version.id);
  const artifactDigest = artifactApprovalDigest(artifacts);
  const publication = edition.publication;
  const content = publication ? readNativePayload(publication) : null;
  const draft = isEditableEdition(edition);
  const recovery = draft ? draftRecoveryBinding(actor, id, edition.version.id, publication?.revision ?? 0, publication?.digest ?? "") : undefined;
  const savedReview = publication && content ? (
    <section>
      <h2>{draft ? "Formal issuance" : "Recipient presentation"}</h2>
      {!draft && <Link href={atelierPresentationPreview(id, number)}>Open full-page recipient preview</Link>}
      <p>Content digest <code>{publication.digest}</code></p>
      {draft && !readyToIssue(edition) && <p>Complete PDF admission and save to bind the supporting document.</p>}
      {draft && readyToIssue(edition) && (
        <form action={issue.bind(null, id, number)}>
          <input type="hidden" name="artifactDigest" value={artifactDigest} />
            <input type="hidden" name="documentHash" value={edition.document?.contentHash ?? ""} />
          <input type="hidden" name="digest" value={publication.digest} />
          <input type="hidden" name="revision" value={publication.revision} />
          <label>Institutional authorization reference <input name="basis" maxLength={500} required /></label>
          <button type="submit">Seal and issue this edition</button>
        </form>
      )}
    </section>
  ) : null;
  const document = edition.document;
  const reviews = await listPreliminaryReviews(id, number, actor);
  // Review pins are existing, digest-verified evidence, not a complete
  // revision archive. Do not manufacture content from overwritten draft rows.
  const historical = reviews.filter(review => review.pinned && review.historicalContent &&
    publication && review.resourceVersion < publication.revision);
  const groups = historical.filter((review, index) => historical.findIndex(other =>
    other.resourceVersion === review.resourceVersion && other.pinned?.digest === review.pinned?.digest &&
    other.pinned?.profile === review.pinned?.profile) === index)
    .sort((a, b) => b.resourceVersion - a.resourceVersion);
  const history = <section className={canvas.history}>
    <header><h2>Composition revision history</h2>
      <p>{edition.instrument.reference} · Edition {String(number).padStart(2, "0")}</p>
      <p>Read only. Historical content does not replace the working composition or change recipient access.</p></header>
    {publication && <article className={canvas.reviewCard}>
      <h3>Current saved revision {publication.revision}</h3>
      <p>{publication.sealedAt ? "Sealed" : "Saved draft"} · {publication.profile}</p>
      <p>Native SHA-256 <code>{publication.digest}</code></p>
      <Link href={atelierPresentationPreview(id, number)} target="_blank">Examine current saved preview ↗</Link>
    </article>}
    {!publication && <p>No saved native composition.</p>}
    <h3>Verified historical review snapshots</h3>
    <p>Only revisions retained in exact preliminary-review evidence can be examined here. Earlier saves without a retained snapshot are not available.</p>
    {groups.length === 0 && <p>No verified historical review snapshot is available for this edition.</p>}
    <HistoricalRevisions snapshots={groups.flatMap(review => {
      const pin = review.pinned;
      const payload = review.historicalContent;
      if (!pin || !payload) return [];
      const matches = historical.filter(item => item.resourceVersion === review.resourceVersion &&
        item.pinned?.digest === pin.digest && item.pinned?.profile === pin.profile);
      const active = matches.filter(item => !item.revokedAt && item.expiresAt > new Date()).length;
      const revoked = matches.filter(item => item.revokedAt).length;
      return [{ revision: review.resourceVersion, digest: pin.digest, profile: pin.profile, content: payload,
        grants: matches.length, active, revoked }];
    })} />
  </section>;
  const canAuthorize = draft && publication?.mode === "NATIVE" && !document;
  const preliminary = (canAuthorize || reviews.length > 0) && <section className={canvas.reception}>
    <header className={canvas.receptionHeader}>
      <div><h2>Preliminary review &amp; reception</h2>
        <p>{publication ? `Current saved composition · Revision ${publication.revision}` : "No saved composition"}</p></div>
    </header>
    {canAuthorize && <details className={canvas.reviewCard}>
      <summary>Authorize preliminary review</summary>
      <form className={canvas.receptionForm} action={authorizeReview.bind(null, id, number, publication.revision, publication.digest)}>
        <p>Bind to saved revision {publication.revision}.</p>
        <label>Recipient name <input name="name" maxLength={191} required /></label>
        <label>Recipient email <input name="email" type="email" maxLength={254} required /></label>
        <label>Institution <input name="institution" maxLength={191} required /></label>
        <label>Access days <input name="days" type="number" min={1} max={30} required /></label>
        <label>Independent agreement PDF <select name="agreement">
          <option value="">Native review only</option>
          {artifacts.filter(item => item.mediaType === "application/pdf" && !item.sealedAt).map(item =>
            <option key={item.id} value={item.id + ":" + item.sha256}>{item.label} · {item.sha256.slice(0, 12)}</option>)}
        </select></label>
        <details><summary>Examine exact binding</summary>
          <p>Native SHA-256 <code>{publication.digest}</code></p>
          {artifacts.filter(item => item.mediaType === "application/pdf" && !item.sealedAt).map(item =>
            <p key={item.id}>{item.label} · Artifact <code>{item.id}</code> · SHA-256 <code>{item.sha256}</code></p>)}
        </details>
        <button>Authorize preliminary review</button>
      </form>
    </details>}
    <h3>Recipients</h3>
    {reviews.length === 0 && <p>No preliminary review grants.</p>}
    {reviews.map(review => {
      const active = !review.revokedAt && review.expiresAt > new Date();
      return <article key={review.id} className={canvas.reviewCard}>
        <header className={canvas.receptionHeader}>
          <h4>{review.recipientEmail}</h4>
          <strong className={canvas.reviewStanding} data-active={active}>{review.revokedAt ? "Revoked" : active ? "Authorized" : "Expired"}</strong>
        </header>
        <dl className={canvas.reviewFacts}>
          <div><dt>Bound review revision</dt><dd>{review.resourceVersion}{publication && publication.revision !== review.resourceVersion ? " · Historical" : ""}</dd></div>
          <div><dt>Access expires</dt><dd>{review.expiresAt.toISOString()}</dd></div>
          {review.pinned && <>
            <div><dt>Last recorded native view</dt><dd>{review.lastViewAt?.toISOString() ?? "No recorded view"}</dd></div>
            <div><dt>Last recorded PDF retrieval</dt><dd>{review.pinned.agreement ? (review.lastDownloadAt?.toISOString() ?? "No recorded retrieval") : "Native review only"}</dd></div>
          </>}
        </dl>
        {!review.pinned && <p>The exact review snapshot could not be verified.</p>}
        {active && review.pinned && <RecipientReviewLink href={preliminaryReviewPath(review.id)} />}
        <details className={canvas.reviewDetails}>
          <summary>Review binding and receipt history</summary>
          {review.pinned ? <>
            <p>{review.pinned.profile} · Content SHA-256 <code>{review.pinned.digest}</code></p>
            {review.pinned.agreement && <p>Agreement PDF <code>{review.pinned.agreement.id}</code> · SHA-256 <code>{review.pinned.agreement.sha256}</code></p>}
          </> : <p>The exact review snapshot could not be verified.</p>}
          {review.revokedAt && <p>Revoked at {review.revokedAt.toISOString()}</p>}
        </details>
        {active && <details className={canvas.reviewDetails}>
          <summary>Revoke review access</summary>
          <form className={canvas.receptionForm} action={revokeReview.bind(null, id, number, review.id)}>
            <label>Revocation reason <input name="reason" maxLength={500} required /></label>
            <button>Confirm revocation</button>
          </form>
        </details>}
      </article>;
    })}
  </section>;
  return (
    <main className={draft ? canvas.workspace : styles.workspace}>
      {!draft && <WorkspaceNavigation id={id} edition={number} />}
      {!draft && <h1>Native composition · Edition {String(number).padStart(2, "0")}</h1>}
      {status === "composition-error" && <p role="alert">The draft could not be saved. Check the block structure, PDF requirements and draft revision.</p>}
      {status === "composition-saved" && <p role="status">Draft saved.</p>}
      {draft && (
        <>
          <Composer key={(recovery?.slot ?? actor.userId) + ":" + id + ":" + number + ":" + (publication?.revision ?? 0) + ":" + (publication?.digest ?? "")} recoveryBinding={recovery}
            history={history}
            workspaceHref={atelierWorkspace(id, number)} registerHref={atelierRegister} initial={content?.blocks ?? []} mode={publication?.mode ?? (edition.document ? "HYBRID" : "NATIVE")}
            profile={publication?.profile ?? "EDITORIAL"} revision={publication?.revision ?? 0}
            edition={{ title: edition.instrument.title, origin: edition.origin.displayName, reference: edition.instrument.reference, edition: number }}
            pdf={document?.contentHash ? { href: atelierWorkspace(id, number, "/preview/pdf"), binding: {
              evidenceId: document.id, versionId: edition.version.id, sha256: document.contentHash,
            } } : undefined}
            savedPreviewHref={publication ? atelierPresentationPreview(id, number) : undefined}
            needsDocumentBinding={Boolean(document && publication?.mode === "HYBRID" && !readyToIssue(edition))}
            initialTerritory={territory === "review" && preliminary ? "review" : undefined}
            savedReview={savedReview} preliminaryReview={preliminary} action={saveComposition.bind(null, id, number)} />
        </>
      )}
      {!draft && savedReview}
      {!draft && <details><summary>Composition revision history</summary>{history}</details>}
      {!draft && preliminary && <details><summary>Preliminary review access</summary>{preliminary}</details>}
    </main>
  );
}
