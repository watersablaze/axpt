import { notFound } from "next/navigation";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { getSessionFromCookie } from "@/lib/auth/session";
import { prisma } from "@/infrastructure/db/prisma";
import { KOMAAS_FOUNDATIONAL } from "@/domains/instruments/access/komaasFoundationalParticipation";
import { loadKomaasLoeMattersWithClient } from "@/domains/institutions/french-ward/commercial/loe/loadKomaasLoeMattersWithClient";
import { parseManifestoBinding, readManifestoReception } from "@/domains/institutions/french-ward/commercial/loe/manifestoReception";
import { projectInstitutionalExpression } from "@/domains/institutions/french-ward/commercial/loe/expressionProjection";

export const dynamic = "force-dynamic";

const labels: Record<string, string> = {
  objectives: "Relationship objectives",
  capacity: "Institutional role",
  classification: "Resource or service classification",
  supply: "Supply availability",
};

export default async function ExpressionPage({ params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params;
  if (!/^LOE-SUB-[a-f0-9-]{36}$/i.test(reference)) notFound();

  const [session, principal] = await Promise.all([getSessionFromCookie(), getPrincipal()]);
  const komana = KOMAAS_FOUNDATIONAL.recipients.komana;
  if (!session?.persistedSessionId || !principal || principal.userId !== komana.id ||
      principal.email !== komana.email || session.userId !== principal.userId ||
      session.persistedSessionId !== principal.sessionId) notFound();

  const matters = await loadKomaasLoeMattersWithClient({ client: prisma, userId: principal.userId });
  const matter = matters?.find(item => item.receipts?.some(receipt => receipt.submission?.reference === reference));
  if (!matter) notFound();

  const submission = await prisma.frenchWardLoeSubmission.findFirst({
    where: { reference, nomination: { is: { memberId: matter.memberId } }, invitation: { is: { status: "CONSUMED" } } },
    select: {
      reference: true, submittedAt: true, particulars: true, declarationSnapshot: true,
      nominationId: true, invitationId: true, recipientUserId: true, requestId: true, grantId: true,
      nomination: { select: { recipientName: true, member: { select: { institutionPartyId: true } } } },
      invitation: { select: { nominationId: true, recipientUserId: true, requestId: true, grantId: true } },
    },
  });
  if (!submission || submission.nominationId !== submission.invitation.nominationId ||
      submission.recipientUserId !== submission.invitation.recipientUserId ||
      submission.requestId !== submission.invitation.requestId ||
      submission.grantId !== submission.invitation.grantId) notFound();

  const snapshot = submission.declarationSnapshot;
  let foundational: string | null = null;
  if (snapshot && typeof snapshot === "object" && !Array.isArray(snapshot) && "manifesto" in snapshot) {
    try {
      const binding = parseManifestoBinding(snapshot.manifesto);
      const reception = await readManifestoReception(prisma, {
        invitationId: submission.invitationId, nominationId: submission.nominationId,
        requestId: submission.requestId, grantId: submission.grantId, recipientUserId: submission.recipientUserId,
        institutionPartyId: submission.nomination.member.institutionPartyId,
      }, binding);
      if (reception.acknowledged) foundational = `${binding.reference} · Edition ${binding.edition} · Acknowledgement recorded`;
    } catch {
      notFound();
    }
    if (!foundational) notFound();
  }

  const responses = projectInstitutionalExpression(submission.particulars);
  const date = submission.submittedAt.toISOString();
  return <main style={{ maxWidth: "72ch", margin: "auto", padding: "2rem 1rem" }}>
    <a href="/chambers/komaas">Return to Komaas Chamber</a>
    <article aria-labelledby="expression-title" style={{ overflowWrap: "anywhere" }}>
      <h1 id="expression-title">Completed Expression</h1>
      <dl>
        <dt>Institution</dt><dd>{matter.displayName}</dd>
        <dt>Representative</dt><dd>{submission.nomination.recipientName}</dd>
        <dt>Submission reference</dt><dd>{submission.reference}</dd>
        <dt>Reception date (UTC)</dt><dd><time dateTime={date}>{date.slice(0, 10)}</time></dd>
        <dt>Documentary standing</dt><dd>Received for institutional review</dd>
        {foundational && <><dt>Foundational reception</dt><dd>{foundational}</dd></>}
      </dl>
      <section aria-labelledby="institutional-responses">
        <h2 id="institutional-responses">Institutional responses</h2>
        {responses.length ? <dl>{responses.map(({ field, values }) =>
          <div key={field}><dt>{labels[field]}</dt><dd>{values.join(", ")}</dd></div>)}</dl>
          : <p>No shareable structured responses were recorded.</p>}
      </section>
    </article>
  </main>;
}
