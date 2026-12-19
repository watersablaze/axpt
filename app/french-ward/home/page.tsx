import { dropEnabled } from "@/domains/institutions/french-ward/document-drop/contract";
import { isAdmin } from "@/domains/auth/isAdmin";
import { canAdministerFrenchWardProfile, FW_PROFILE_ADMIN_PATH } from "@/domains/institutional-access/frenchWardProfileAdministration";
import { DirectLoeOrigination } from "./DirectLoeOrigination";
import { directLoeMemberScope, resolveFrenchWardDirectLoeScope } from "@/domains/institutions/french-ward/commercial/loe/resolveFrenchWardDirectLoeScope";
import { loadCommercialIntroductions } from "@/domains/institutions/french-ward/commercial/loe/komaasCommercialIntroductions";
import { CommercialAdmissionDesk } from "../../chambers/komaas/institutions/CommercialAdmissionDesk";
import { isLoeRuntimeEnabled } from "@/domains/institutions/french-ward/commercial/loe/loeRuntimeBoundary";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import Link from "next/link";
import { requireChambersAdministrator } from "../../admin/chambers/requireChambersAdministrator";
import previewStyles from "../../admin/chambers/chambers.module.css";
import HomeWorkspaceShell from "./HomeWorkspaceShell";
import { loadFrenchWardLoeWorkspaceWithClient } from "@/domains/institutions/french-ward/commercial/loe/loadFrenchWardLoeWorkspaceWithClient";
import { createPassageRehearsalMatters } from "./passageRehearsal";

import { getPrincipal } from "@/domains/auth/getPrincipal";
import { PERMISSIONS } from "@/domains/auth/permissions";
import {
  loadCurrentFrenchWardGoverningStandingWithClient,
} from "@/domains/institutions/french-ward/governance/loadCurrentFrenchWardGoverningStandingWithClient";
import {
  loadFrenchWardHomeWithClient,
} from "@/domains/institutions/french-ward/home/loadFrenchWardHomeWithClient";
import {
  loadCurrentFrenchWardInstitutionalParticipantWithClient,
} from "@/domains/institutions/french-ward/participants/loadCurrentFrenchWardInstitutionalParticipantWithClient";
import {
  FRENCH_WARD_ACTION,
  resolveFrenchWardActionAuthorityWithClient,
} from "@/domains/institutions/french-ward/governance/resolveFrenchWardActionAuthorityWithClient";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = {
  title: "French-Ward Home",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function FrenchWardHomePage({
  searchParams,
}: {
  searchParams?: Promise<{
    module?: string;
    post?: string;
    passageRehearsal?: string;
    chambersReview?: string;
    desk?: string;
    record?: string;
    result?: string;
    institution?: string;
    review?: string;
  }>;
}) {
  const resolvedSearchParams = await searchParams;
  const requestedLoe = resolvedSearchParams?.module === "loe";
  const presentationPreview = resolvedSearchParams?.chambersReview === "1";
  const principal = presentationPreview
    ? await requireChambersAdministrator()
    : await getPrincipal();

  if (!principal) {
    const requestedPost =
      resolvedSearchParams?.module === "bulletin" &&
      typeof resolvedSearchParams.post === "string" &&
      resolvedSearchParams.post.length > 0 &&
      resolvedSearchParams.post.length <= 128
        ? resolvedSearchParams.post
        : null;

    const returnPath = requestedPost
      ? `/french-ward/home?module=bulletin&post=${encodeURIComponent(requestedPost)}`
      : requestedLoe
        ? resolvedSearchParams?.desk === "admission"
          ? "/french-ward/home?module=loe&desk=admission"
          : "/french-ward/home?module=loe"
        : "/french-ward/home";

    redirect(`/login?next=${encodeURIComponent(returnPath)}`);
  }

  const governingStanding =
    await loadCurrentFrenchWardGoverningStandingWithClient({
      client: prisma,
      userId: principal.userId,
    });

  const institutionalParticipant =
    await loadCurrentFrenchWardInstitutionalParticipantWithClient({
      client: prisma,
      userId: principal.userId,
    });

  const adminReview =
    principal.roles.includes("ADMIN_PLATFORM");
  const canReadArpRegister = Boolean(governingStanding?.active);
  const canReadBulletin =
    Boolean(governingStanding?.active) ||
    principal.permissions.includes(PERMISSIONS.FRENCH_WARD_BULLETIN_PUBLISH);

  if (
    !presentationPreview &&
    !adminReview &&
    !governingStanding?.active &&
    !institutionalParticipant?.active
  ) {
    redirect("/french-ward");
  }

  const completed =
    await prisma.frenchWardOrientationCompletion.findUnique({
      where: {
        userId_orientationVersion: {
          userId: principal.userId,
          orientationVersion: "FW-ORIENTATION-V1",
        },
      },
      select: { id: true },
    });

  if (!completed && !presentationPreview) {
    redirect("/french-ward/orientation");
  }

  const initialModule =
    resolvedSearchParams?.module ===
    "documents"
      ? "documents"
      : resolvedSearchParams?.module ===
          "actions"
        ? "actions"
        : resolvedSearchParams?.module === "bulletin" && canReadBulletin
          ? "bulletin"
          : resolvedSearchParams?.module === "arp" && canReadArpRegister
            ? "arp"
            : undefined;

  const now = new Date();
  const arpAppointments = canReadArpRegister
    ? await prisma.representativeProgramAppointment.findMany({
        where: {
          participant: { standing: "ACTIVE" },
          instrument: { status: { in: ["EXECUTED", "ACTIVE"] } },
          effectiveAt: { lte: now },
          endedAt: null,
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
        orderBy: [{ participant: { displayName: "asc" } }, { id: "asc" }],
        select: {
          id: true,
          appointmentClass: true,
          effectiveAt: true,
          expiresAt: true,
          participant: { select: { displayName: true, docketReference: true } },
          instrument: { select: { reference: true } },
        },
      })
    : null;

  const bulletinPosts = canReadBulletin
    ? await prisma.frenchWardBulletinPost.findMany({
        where: { publishedAt: { not: null } },
        orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
        select: { id: true, title: true, body: true, publishedAt: true, urgent: true, pdfName: true },
      })
    : null;

  const [
    sendLoiAuthority,
    registerBuyerTransactionAuthority,
    promoteIntakeToOpportunityAuthority,
  ] = await Promise.all([
    resolveFrenchWardActionAuthorityWithClient({
      client: prisma,
      userId: principal.userId,
      action:
        FRENCH_WARD_ACTION.SEND_LOI,
    }),

    resolveFrenchWardActionAuthorityWithClient({
      client: prisma,
      userId: principal.userId,
      action:
        FRENCH_WARD_ACTION.REGISTER_BUYER_TRANSACTION,
    }),

    resolveFrenchWardActionAuthorityWithClient({
      client: prisma,
      userId: principal.userId,
      action:
        FRENCH_WARD_ACTION.PROMOTE_INTAKE_TO_OPPORTUNITY,
    }),
  ]);

  const actions = {
    governing:
      Boolean(governingStanding?.active),

    sendLoi:
      sendLoiAuthority.allowed,

    registerBuyerTransaction:
      registerBuyerTransactionAuthority.allowed,

    promoteIntakeToOpportunity:
      promoteIntakeToOpportunityAuthority.allowed,
  };

  const home =
    await loadFrenchWardHomeWithClient({
      client: prisma,
      canViewLiveMatters: adminReview || Boolean(governingStanding?.active),

      participant: governingStanding?.active
        ? {
            name:
              governingStanding.displayName,
            institutionalTitle:
              governingStanding.institutionalTitle,
            secondaryTitle:
              governingStanding.secondaryTitle,
            reference:
              governingStanding.reference,
            kind:
              "GOVERNING",
            capacityClass:
              null,
          }
        : institutionalParticipant?.active
          ? {
              name:
                institutionalParticipant.displayName,
              institutionalTitle:
                institutionalParticipant.institutionalTitle,
              secondaryTitle:
                institutionalParticipant.secondaryTitle,
              reference:
                institutionalParticipant.reference,
              kind:
                "INSTITUTIONAL",
              capacityClass:
                institutionalParticipant.capacityClass,
            }
          : {
              name:
                principal.displayName?.trim() ||
                principal.email,
              institutionalTitle:
                "Administrative Review",
              secondaryTitle:
                null,
              reference:
                null,
              kind:
                "ADMINISTRATIVE_REVIEW",
              capacityClass:
                null,
            },
    });

  const loeRows = presentationPreview ? [{
    id: "preview-nomination",
    reference: "LOE-NOM-PREVIEW",
    memberId: "preview-institution",
    recipientName: "Example authorized representative",
    recipientEmail: "representative@example.invalid",
    recipientPosition: "Institutional representative",
    state: "NOMINATED",
    reviewPending: true,
  }] : await loadFrenchWardLoeWorkspaceWithClient({ client: prisma, userId: principal.userId });
  const introductions = !presentationPreview && loeRows !== null ? await loadCommercialIntroductions(false) : null;
  const origin = !presentationPreview && loeRows !== null && isLoeRuntimeEnabled()
    ? await resolveFrenchWardDirectLoeScope(prisma, principal.userId, now) : null;
  const originMembers = origin ? await prisma.institutionalCoordinationMember.findMany({
    where: directLoeMemberScope(origin, now),
    select: { id: true, institutionParty: { select: { displayName: true } } },
    orderBy: { institutionParty: { displayName: "asc" } },
  }) : [];
  const showAdmission = requestedLoe && resolvedSearchParams?.desk === "admission"
    && !presentationPreview && loeRows !== null;

  return (
    <>
    {presentationPreview && <aside className={previewStyles.previewBar}>
      <Link href="/admin/chambers/komaas">Komaas administration</Link>
      {" · Administrator review · LOE queue example"}
    </aside>}
    <HomeWorkspaceShell
      documentInboxHref={!presentationPreview && dropEnabled() && isAdmin(principal) && principal.permissions.includes(PERMISSIONS.SYSTEM_MANAGE_AUTH) ? "/admin/french-ward/document-inbox" : undefined}
      institutionalAdminHref={!presentationPreview && await canAdministerFrenchWardProfile(prisma, principal)
        ? FW_PROFILE_ADMIN_PATH : undefined}
      loePresentationPreview={presentationPreview}
      loeExecutionEnabled={!presentationPreview && isLoeRuntimeEnabled()}
      key={showAdmission ? "admission" : requestedLoe ? "loe:" + (resolvedSearchParams?.review ?? "") : "home"}
      loeRows={loeRows}
      loeReviewReference={resolvedSearchParams?.review}
      directLoeOrigination={origin ? <DirectLoeOrigination canPrepareNew={Boolean(introductions?.directPrepare)} selectedInstitution={resolvedSearchParams?.review ? undefined : resolvedSearchParams?.institution} members={originMembers.map(
        (member: { id: string; institutionParty: { displayName: string } }) =>
          ({ id: member.id, name: member.institutionParty.displayName }),
      )} /> : undefined}
      pendingAdmissions={introductions?.records.filter(record => !record.admitted).length}
      canAdmit={introductions?.register ?? false}
      commercialAdmission={showAdmission
        ? <CommercialAdmissionDesk query={resolvedSearchParams ?? {}} embedded /> : undefined}
      home={home}
      passageRehearsal={
        process.env.NODE_ENV === "development" &&
        resolvedSearchParams?.passageRehearsal === "1"
          ? createPassageRehearsalMatters(now)
          : undefined
      }
      actions={presentationPreview ? {
        governing: false, sendLoi: false, registerBuyerTransaction: false, promoteIntakeToOpportunity: false,
      } : actions}
      initialModule={presentationPreview || (requestedLoe && loeRows !== null) ? "loe" : initialModule}
      initialBulletinPostId={
        initialModule === "bulletin" &&
        typeof resolvedSearchParams?.post === "string" &&
        resolvedSearchParams.post.length <= 128
          ? resolvedSearchParams.post
          : undefined
      }
      arpAppointments={arpAppointments?.map((appointment) => ({
        ...appointment,
        effectiveAt: appointment.effectiveAt?.toISOString() ?? null,
        expiresAt: appointment.expiresAt?.toISOString() ?? null,
      })) ?? null}
      canPublishBulletin={!presentationPreview && principal.permissions.includes(PERMISSIONS.FRENCH_WARD_BULLETIN_PUBLISH)}
      bulletinPosts={bulletinPosts?.flatMap((post) =>
        post.publishedAt
          ? [{ ...post, publishedAt: post.publishedAt.toISOString() }]
          : [],
      ) ?? null}
    />
    </>
  );
}
