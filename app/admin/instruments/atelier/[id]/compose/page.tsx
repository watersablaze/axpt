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
import Composer from "./Composer";

import { grantPreliminaryReview, listPreliminaryReviews, revokePreliminaryReview } from "@/domains/instruments/atelier/preliminaryReview";
import { preliminaryReviewPath } from "@/domains/instruments/atelier/paths";

async function authorizeReview(id: string, edition: number, revision: number, digest: string, form: FormData) {
  "use server";
  const actor = await requireAtelierOperator();
  await grantPreliminaryReview(id, edition, actor, {
    revision, digest, email: field(form, "email"), name: field(form, "name"),
    institution: field(form, "institution"), days: Number(field(form, "days")), agreement: field(form, "agreement") || undefined,
  });
  redirect(atelierWorkspace(id, edition, "/compose"));
}

async function revokeReview(id: string, edition: number, grantId: string, form: FormData) {
  "use server";
  await revokePreliminaryReview(id, grantId, await requireAtelierOperator(), field(form, "reason"));
  redirect(atelierWorkspace(id, edition, "/compose"));
}

export default async function ComposePage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ edition?: string; status?: string }>;
}) {
  await requireAtelierOperator();
  const [{ id }, { edition: requested, status }] = await Promise.all([params, searchParams]);
  const number = atelierEditionNumber(requested);
  if (!number) notFound();
  const edition = await getEdition(prisma, id, number);
  if (!edition) notFound();
  const artifacts = await listEditionArtifacts(prisma, edition.version.id);
  const artifactDigest = artifactApprovalDigest(artifacts);
  const publication = edition.publication;
  const content = publication ? readNativePayload(publication) : null;
  const draft = isEditableEdition(edition);
  const savedReview = publication && content ? (
    <section>
      <h2>Recipient presentation</h2>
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
  const reviews = await listPreliminaryReviews(id);
  const canAuthorize = draft && publication?.mode === "NATIVE" && !document;
  const preliminary = (canAuthorize || reviews.length > 0) && <section>

    {canAuthorize && <form action={authorizeReview.bind(null, id, number, publication.revision, publication.digest)}>
      <p>Share saved draft revision {publication.revision}. Content SHA-256 <code>{publication.digest}</code></p>
      <label>Recipient name <input name="name" maxLength={191} required /></label>
      <label>Recipient email <input name="email" type="email" maxLength={254} required /></label>
      <label>Institution <input name="institution" maxLength={191} required /></label>
      <label>Access days <input name="days" type="number" min={1} max={30} required /></label>
      <label>Independent agreement PDF <select name="agreement">
        <option value="">Native review only</option>
        {artifacts.filter(item => item.mediaType === "application/pdf" && !item.sealedAt).map(item =>
          <option key={item.id} value={item.id + ":" + item.sha256}>{item.label} · SHA-256 {item.sha256}</option>)}
      </select></label>
      <button>Authorize preliminary review</button>
    </form>}
    {reviews.map(review => <div key={review.id}>
      <p>{review.recipientEmail} · Draft revision {review.resourceVersion} · {review.revokedAt ? "Revoked" :
        review.expiresAt <= new Date() ? "Expired" : "Expires " + review.expiresAt.toISOString()}</p>
      <p>Content SHA-256 <code>{review.resourceReference.split(":").at(-1)}</code></p>
      {!review.revokedAt && review.expiresAt > new Date() && <>
        <Link prefetch={false} href={preliminaryReviewPath(review.id)}>Recipient review link</Link>
        <form action={revokeReview.bind(null, id, number, review.id)}>
          <label>Revocation reason <input name="reason" maxLength={500} required /></label>
          <button>Revoke review access</button>
        </form>
      </>}
    </div>)}
  </section>;
  return (
    <main className={draft ? canvas.workspace : styles.workspace}>
      {!draft && <WorkspaceNavigation id={id} edition={number} />}
      {!draft && <h1>Native composition · Edition {String(number).padStart(2, "0")}</h1>}
      {status === "composition-error" && <p role="alert">The draft could not be saved. Check the block structure, PDF requirements and draft revision.</p>}
      {status === "composition-saved" && <p role="status">Draft saved.</p>}
      {draft && (
        <>
          <Composer key={id + ":" + number + ":" + (publication?.revision ?? 0)} draftKey={id + ":" + number}
            workspaceHref={atelierWorkspace(id, number)} registerHref={atelierRegister} initial={content?.blocks ?? []} mode={publication?.mode ?? (edition.document ? "HYBRID" : "NATIVE")}
            profile={publication?.profile ?? "EDITORIAL"} revision={publication?.revision ?? 0}
            edition={{ title: edition.instrument.title, origin: edition.origin.displayName, reference: edition.instrument.reference, edition: number }}
            pdf={document?.contentHash ? { href: atelierWorkspace(id, number, "/preview/pdf"), binding: {
              evidenceId: document.id, versionId: edition.version.id, sha256: document.contentHash,
            } } : undefined}
            savedPreviewHref={publication ? atelierPresentationPreview(id, number) : undefined}
            needsDocumentBinding={Boolean(document && publication?.mode === "HYBRID" && !readyToIssue(edition))}
            savedReview={savedReview} preliminaryReview={preliminary} action={saveComposition.bind(null, id, number)} />
        </>
      )}
      {!draft && savedReview}
      {!draft && preliminary && <details><summary>Preliminary review access</summary>{preliminary}</details>}
    </main>
  );
}
