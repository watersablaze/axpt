import { notFound, redirect } from "next/navigation";
import { acknowledgeKomaasDelegation } from "@/domains/instruments/commands/acknowledgeKomaasDelegation";
import { acknowledgeKomaasFoundationalParticipation } from "@/domains/instruments/commands/acknowledgeKomaasFoundationalParticipation";
import { resolveKomaasFoundationalChamberAdmissionWithClient } from "@/domains/instruments/access/resolveKomaasFoundationalChamberAdmissionWithClient";
import { getSessionFromCookie } from "@/lib/auth/session";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { prisma } from "@/infrastructure/db/prisma";
import { resolveKomaasChamberAdmissionWithClient } from "@/domains/instruments/access/resolveKomaasChamberAdmissionWithClient";
import { loadKomaasLoeMattersWithClient } from "@/domains/institutions/french-ward/commercial/loe/loadKomaasLoeMattersWithClient";
import KomaasChamberClient from "./KomaasChamberClient";
export const dynamic = "force-dynamic";
export default async function KomaasChamberPage({searchParams}:{searchParams:Promise<{orientation?:string}>}) {
  const orientationQuery=await searchParams;
  const session = await getSessionFromCookie();
  if (!session?.userId) redirect("/login?next=%2Fchambers%2Fkomaas");
  const principal = await getPrincipal();
  if (
    !principal ||
    principal.userId !== session.userId ||
    !session.persistedSessionId ||
    principal.sessionId !== session.persistedSessionId
  ) {
    notFound();
  }
  // Executive-approved basic workspace participation is distinct from
  // protected delegated actions. No reciprocal issuers/acceptor required here.
  const foundation = await resolveKomaasFoundationalChamberAdmissionWithClient({
    client:prisma,userId:principal.userId,email:principal.email,
  });
  if (foundation.orientationRequired && foundation.invitationId && foundation.agreementSha256) {
    const displayedInvitationId=foundation.invitationId;
    const displayedAgreementSha256=foundation.agreementSha256;
    async function acknowledgeFoundation() {
      "use server";
      try {
        await acknowledgeKomaasFoundationalParticipation(displayedInvitationId,displayedAgreementSha256);
      } catch(error) {
        if (error instanceof Error && error.message==='FOUNDATIONAL_ORIENTATION_STALE')
          redirect('/chambers/komaas?orientation=refresh-required');
        throw error;
      }
      redirect("/chambers/komaas");
    }
    return <main style={{maxWidth:740,margin:"3rem auto",padding:"1.5rem"}}>
      <h1>Foundational Participation &amp; Institutional Orientation</h1>
      {orientationQuery.orientation==='refresh-required' && <p role="alert">The participation invitation or agreement has changed. Review the current decision below before acknowledging.</p>}
      <p>Komaas Group of Companies and French-Ward, Inc. · Partnership Agreement, November 2026.</p>
      <p>This orientation admits you to a shared institutional coordination workspace.
         It does not grant LOE nomination, Treasury, financial execution, investment commitment, or commercial signing authority.</p>
      <details open><summary>Expand foundational participation decision</summary>
        <section>
          <h2>Partnership basis</h2>
          <p>Agreement KG-FWI-PA-2026-001. Clauses 2(a), 2(c), 2(e)(V), 2(f) and 2(g):
             joint project coordination, institutional engagement, AXPT canonical coordination and records,
             authorized representation, and stakeholder development.</p>
          <h2>Workspace conditions</h2>
          <p>Access is personal and attributable; respect each institution's separate authority.
             Project commitments require approved Project Agreements and applicable mandates.
             Financial and Treasury operations remain separately controlled.</p>
          <p>Executed agreement SHA-256: <code>{foundation.agreementSha256}</code></p>
          <p>Invitation reference: <code>{foundation.invitationId}</code></p>
          <p>By acknowledging, you consent only to personal foundational workspace participation
             and the conditions presented above. No delegated operational authority is conferred.</p>
        </section>
      </details>
      <form action={acknowledgeFoundation}>
        <button type="submit">I acknowledge the foundational participation conditions and enter</button>
      </form>
    </main>;
  }
  if (foundation.allowed) return <KomaasChamberClient loeMatters={null}/>;
  const admission = await resolveKomaasChamberAdmissionWithClient({client:prisma,userId:principal.userId});
  if (admission.reason === "CHAMBER_ACKNOWLEDGEMENT_REQUIRED" && admission.acknowledgementDelegationId) {
    const userId = principal.userId;
    const delegationId = admission.acknowledgementDelegationId;
    async function acknowledge() {
      "use server";
      const currentSession = await getSessionFromCookie();
      const currentPrincipal = await getPrincipal();
      if (!currentSession?.persistedSessionId || currentSession.userId !== userId ||
          !currentPrincipal || currentPrincipal.userId !== userId ||
          currentPrincipal.sessionId !== currentSession.persistedSessionId) notFound();
      const current = await resolveKomaasChamberAdmissionWithClient({ client: prisma, userId });
      if (current.allowed) redirect("/chambers/komaas");
      if (current.reason !== "CHAMBER_ACKNOWLEDGEMENT_REQUIRED" ||
          current.acknowledgementDelegationId !== delegationId) notFound();
      await acknowledgeKomaasDelegation(delegationId);
      redirect("/chambers/komaas");
    }

    return <main>
      <h1>Komaas Chamber</h1>
      <p>Acknowledge your individual Chamber access to continue.</p>
      <form action={acknowledge}>
        <button type="submit">Acknowledge and enter</button>
      </form>
    </main>;
  }
  if (!admission.allowed) notFound();
  return <KomaasChamberClient loeMatters={await loadKomaasLoeMattersWithClient({client:prisma,userId:principal.userId})}/>;
}
