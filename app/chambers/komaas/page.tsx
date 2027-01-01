import {
  readKomaasPersonalRecipientSession,
} from "@/domains/auth/recipientEntrance/recipientSessionReader";
import {
  acknowledgeKomaasPersonalFoundation,
} from "@/domains/instruments/commands/acknowledgeKomaasPersonalFoundation";
import { KOMAAS_FOUNDATIONAL } from "@/domains/instruments/access/komaasFoundationalParticipation";
import { resolveFrenchWardDirectLoeScope } from "@/domains/institutions/french-ward/commercial/loe/resolveFrenchWardDirectLoeScope";
import { isLoeRuntimeEnabled } from "@/domains/institutions/french-ward/commercial/loe/loeRuntimeBoundary";
import { revalidatePath } from "next/cache";
import { loadCommercialIntroductions, prepareCommercialIntroduction } from "@/domains/institutions/french-ward/commercial/loe/komaasCommercialIntroductions";
import {
  hasKomaasLoeScopedAcceptance, loadKomaasLoeAcceptanceTarget, LOE_ACCEPTANCE_VERSION,
} from "@/domains/institutions/french-ward/commercial/loe/resolveKomaasLoeNominationScope";
import { canCoordinateRoyalIntroductions, persistRoyalIntroduction, readRoyalIntroductions } from "@/domains/instruments/access/komaasRoyalIntroductions";
import type { RoyalIntroductionSave } from "@/domains/instruments/access/komaasRoyalIntroductionContract";
import { FoundationalOrientation, NominationAcknowledgment } from "./FoundationalOrientation";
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
import OrientationFolio, { parseOrientationChapter } from "./_consortiumOrientation/OrientationFolio";
import { KomaasPersonalReception } from "./KomaasPersonalReception";
import {
  readRelationshipContributions,
  appendRelationshipContribution,
} from "@/domains/instruments/access/komaasRelationshipContributions";
export const dynamic = "force-dynamic";
export default async function KomaasChamberPage({searchParams}:{searchParams:Promise<{orientation?:string;consortiumOrientation?:string}>}) {
  const orientationQuery=await searchParams;
  const consortiumChapter = parseOrientationChapter(orientationQuery.consortiumOrientation);
  const session = await getSessionFromCookie();
  if (!session?.userId) {
    const reception = await readKomaasPersonalRecipientSession();

    if (!reception?.foundation) {
      redirect("/login?next=%2Fchambers%2Fkomaas");
    }

    const displayedInvitationId =
      reception.foundation.invitationId;
    const displayedAgreementSha256 =
      reception.foundation.agreementSha256;
    const acknowledged =
      reception.foundation.stage === "ACKNOWLEDGED";

    async function acknowledgePersonal(formData: FormData) {
      "use server";

      if (
        formData.get("acknowledged") !== "yes" ||
        formData.has("nominationAcknowledged")
      ) notFound();

      try {
        await acknowledgeKomaasPersonalFoundation(
          displayedInvitationId,
          displayedAgreementSha256,
        );
      } catch (error) {
        if (
          error instanceof Error &&
          error.message === "FOUNDATIONAL_ORIENTATION_STALE"
        ) {
          redirect("/chambers/komaas?orientation=refresh-required");
        }
        throw error;
      }

      redirect("/chambers/komaas");
    }

    if (acknowledged) {
      if (consortiumChapter !== null) {
        return <OrientationFolio chapter={consortiumChapter} />;
      }
      return <KomaasPersonalReception participantName="King Komana" />;
    }

    return <FoundationalOrientation
      participantName="King Komana"
      agreementSha256={displayedAgreementSha256}
            agreementHref="/chambers/komaas/personal/agreement"
      invitationId={displayedInvitationId}
      acknowledged={acknowledged}
      nominationAcknowledgment={false}
      refreshRequired={orientationQuery.orientation === "refresh-required"}
      acknowledge={acknowledged ? undefined : acknowledgePersonal}
    />;
  }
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
  const now = new Date();
  const acceptanceTarget = await loadKomaasLoeAcceptanceTarget(prisma, principal.userId, now);
  const consent = acceptanceTarget?.requiresIndividualAcceptance ? {
    bindingId: acceptanceTarget.id, authorityId: acceptanceTarget.nominationAuthorityId,
    version: LOE_ACCEPTANCE_VERSION,
  } : undefined;
  const needsScopedConsent = acceptanceTarget?.requiresIndividualAcceptance &&
    !await hasKomaasLoeScopedAcceptance(prisma, acceptanceTarget, now);
  const invitationId = foundation.invitationId;
  const agreementSha256 = foundation.agreementSha256;
  const alreadyAdmitted = foundation.allowed;

  async function acknowledgeFoundation(formData: FormData) {
    "use server";
    const acceptsNomination = formData.get("nominationAcknowledged") === "yes";
    if (!invitationId || !agreementSha256 || (alreadyAdmitted ? !acceptsNomination : formData.get("acknowledged") !== "yes") ||
        (acceptsNomination && !consent)) notFound();
    try {
      await acknowledgeKomaasFoundationalParticipation(invitationId, agreementSha256, acceptsNomination ? consent : undefined);
    } catch (error) {
      if (error instanceof Error && error.message === "FOUNDATIONAL_ORIENTATION_STALE")
        redirect("/chambers/komaas?orientation=refresh-required");
      throw error;
    }
    redirect("/chambers/komaas");
  }

  if (foundation.orientationRequired && invitationId && agreementSha256) {
    return <FoundationalOrientation
      participantName={principal.displayName?.trim() || undefined}
      agreementSha256={agreementSha256}
      invitationId={invitationId}
      nominationAcknowledgment={Boolean(consent)}
      refreshRequired={orientationQuery.orientation === "refresh-required"}
      acknowledge={acknowledgeFoundation}
    />;
  }
  if (foundation.allowed) {
    // Preserve outstanding individual nomination consent.
    if (consortiumChapter !== null && !needsScopedConsent) return <OrientationFolio chapter={consortiumChapter} />;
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
    async function saveContribution(memberId: string, text: string, requestId: string) {
      "use server";
      await appendRelationshipContribution(memberId, text, requestId);
      revalidatePath("/chambers/komaas");
    }
    const contributions = canCoordinate
      ? await readRelationshipContributions()
      : {};
    const commercial = await loadCommercialIntroductions(false);
    async function saveCommercial(data: FormData) {
      "use server";
      const id = await prepareCommercialIntroduction(data);
      revalidatePath("/chambers/komaas");
      revalidatePath("/french-ward/home");
      return id;
    }
    const canOriginate = Boolean(commercial?.review && isLoeRuntimeEnabled() &&
      await resolveFrenchWardDirectLoeScope(prisma, principal.userId, new Date()));
    return <>
      {needsScopedConsent && <section aria-labelledby="loe-acceptance-title" style={{ padding: "1rem" }}>
        <h2 id="loe-acceptance-title">LOE nomination responsibility</h2>
        {orientationQuery.orientation === "refresh-required" && <p role="alert">The acceptance terms changed. Review and confirm again.</p>}
        <form action={acknowledgeFoundation}>
          <NominationAcknowledgment />
          <button type="submit">Confirm nomination responsibility</button>
        </form>
      </section>}
      <KomaasChamberClient
      canExamineExpressions={principal.userId === KOMAAS_FOUNDATIONAL.recipients.komana.id &&
        principal.email === KOMAAS_FOUNDATIONAL.recipients.komana.email}
      accountName={principal.displayName?.trim() || principal.email}
      frenchWardLoe={commercial?.review ?? false} canOriginate={canOriginate}
      loeMatters={await loadKomaasLoeMattersWithClient({ client: prisma, userId: principal.userId })}
      royalIntroductions={canCoordinate ? await readRoyalIntroductions(prisma, principal.userId, principal.email) : undefined}
      saveCommercial={commercial?.prepare ? saveCommercial : undefined}
      pendingCommercial={commercial?.records.filter(record => !record.admitted).map(({id, name}) => ({id, name}))}
      nominator={principal.displayName?.trim() || "Authenticated Chamber coordinator"}
      saveRoyalIntroduction={canCoordinate ? saveIntroduction : undefined}
      contributions={contributions}
      saveContribution={canCoordinate ? saveContribution : undefined}
      />
    </>;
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
  if (consortiumChapter !== null) return <OrientationFolio chapter={consortiumChapter} />;
  return <KomaasChamberClient accountName={principal.displayName?.trim() || principal.email} loeMatters={await loadKomaasLoeMattersWithClient({client:prisma,userId:principal.userId})}/>;
}
