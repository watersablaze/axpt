import { canCoordinateRoyalIntroductions, persistRoyalIntroduction, readRoyalIntroductions } from "@/domains/instruments/access/komaasRoyalIntroductions";
import type { RoyalIntroductionSave } from "@/domains/instruments/access/komaasRoyalIntroductionContract";
import { FoundationalOrientation } from "./FoundationalOrientation";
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
    async function acknowledgeFoundation(formData: FormData) {
      "use server";
      if (formData.get("acknowledged") !== "yes") notFound();
      try {
        await acknowledgeKomaasFoundationalParticipation(displayedInvitationId,displayedAgreementSha256);
      } catch(error) {
        if (error instanceof Error && error.message==='FOUNDATIONAL_ORIENTATION_STALE')
          redirect('/chambers/komaas?orientation=refresh-required');
        throw error;
      }
      redirect("/chambers/komaas");
    }
    return <FoundationalOrientation
      agreementSha256={displayedAgreementSha256}
      invitationId={displayedInvitationId}
      refreshRequired={orientationQuery.orientation === "refresh-required"}
      acknowledge={acknowledgeFoundation}
    />;
  }
  if (foundation.allowed) {
    const canCoordinate = await canCoordinateRoyalIntroductions(prisma, principal.userId, principal.email);
    async function saveIntroduction(input: Parameters<RoyalIntroductionSave>[0]) {
      "use server";
      const currentSession = await getSessionFromCookie();
      const currentPrincipal = await getPrincipal();
      if (!currentSession?.persistedSessionId || !currentPrincipal ||
          currentSession.persistedSessionId !== currentPrincipal.sessionId ||
          currentSession.userId !== currentPrincipal.userId) notFound();
      return persistRoyalIntroduction(prisma, {
        userId: currentPrincipal.userId, email: currentPrincipal.email, sessionId: currentSession.persistedSessionId,
      }, input);
    }
    return <KomaasChamberClient
      loeMatters={await loadKomaasLoeMattersWithClient({ client: prisma, userId: principal.userId })}
      royalIntroductions={canCoordinate ? await readRoyalIntroductions(prisma, principal.userId, principal.email) : undefined}
      saveRoyalIntroduction={canCoordinate ? saveIntroduction : undefined}
    />;
  }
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
