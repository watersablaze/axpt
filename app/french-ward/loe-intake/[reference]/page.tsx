import { validManifestoConfirmation, verifiedManifestoManuscript } from "@/domains/institutions/french-ward/commercial/loe/manifestoReception";
import { createHash } from "node:crypto";
import { notFound, redirect } from "next/navigation";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { prisma } from "@/infrastructure/db/prisma";
import { getSessionFromCookie } from "@/lib/auth/session";
import { isLoeRuntimeEnabled } from "@/domains/institutions/french-ward/commercial/loe/loeRuntimeBoundary";
import { LoeEntranceStatusError, resolveLoeRecipientEntranceWithClient } from "@/domains/institutions/french-ward/commercial/loe/resolveLoeRecipientEntranceWithClient";
import LoeRecipientClient from "./LoeRecipientClient";
import { cookies } from "next/headers";
import {
  deliveredCredentialCookie,
  deliveredCredentialOptions,
  validDeliveredCredential,
} from "@/domains/institutions/french-ward/commercial/loe/loeDeliveredCredential";

export const dynamic = "force-dynamic";

export default async function LoeRecipientPage({ params }: { params: Promise<{ reference: string }> }) {
  if (!isLoeRuntimeEnabled()) notFound();
  const { reference } = await params;
  if (!/^LOE-[a-f0-9-]{36}$/i.test(reference)) notFound();
  if (!(await getSessionFromCookie())?.userId) {
    redirect("/login?next=" + encodeURIComponent("/french-ward/loe-intake/" + reference));
  }

  async function openInvitation(credential: string, confirmation?: { principles: number[]; confirmed: boolean }) {
    "use server";
    if (!isLoeRuntimeEnabled()) return { ok: false, reason: "unavailable" } as const;
    if (typeof credential !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(credential)) return { ok: false, reason: "invalid" } as const;
    const session = await getSessionFromCookie();
    const principal = await getPrincipal();
    if (!session?.persistedSessionId || !principal ||
        session.userId !== principal.userId || session.persistedSessionId !== principal.sessionId) return { ok: false, reason: "signIn" } as const;
    try {
      const input = {
        sessionId: session.persistedSessionId, reference, recipientUserId: principal.userId, email: principal.email,
        credentialHash: createHash("sha256").update(credential).digest("hex"),
      };
      const invitation = confirmation === undefined
        ? await resolveLoeRecipientEntranceWithClient({ ...input, client: prisma })
        : await prisma.$transaction(async tx => {
          if (!validManifestoConfirmation(confirmation?.principles, confirmation?.confirmed)) throw Error("ECN_CONFIRMATION_REQUIRED");
          // Serialize with submission and revocation on the existing invitation row.
          const locked = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT id FROM "FrenchWardLoeInvitation"
            WHERE reference = ${reference} AND "recipientUserId" = ${principal.userId} FOR UPDATE
          `;
          if (locked.length !== 1) throw Error("LOE_ACCESS_DENIED");
          const qualified = await resolveLoeRecipientEntranceWithClient({ ...input, client: tx, invitationId: locked[0].id });
          if (!qualified.manifesto || !qualified.reception) throw Error("ECN_CONFIRMATION_UNAVAILABLE");
          await verifiedManifestoManuscript(tx, qualified.manifesto);
          if (!qualified.reception.acknowledged) {
            await tx.frenchWardLoeEvent.create({ data: {
              eventKey: qualified.reception.key, kind: "ECN_MANIFESTO_ACKNOWLEDGED",
              invitationId: qualified.invitationId, nominationId: qualified.nominationId,
              actorUserId: principal.userId, metadata: qualified.reception.evidence, occurredAt: new Date(),
            } });
          }
          return qualified;
        }, { isolationLevel: "ReadCommitted" });
      const recipient = invitation.manifesto
        ? await prisma.user.findUnique({ where: { id: principal.userId }, select: { name: true } })
        : null;
      const detail = { ok: true, manifestoPathway: Boolean(invitation.manifesto),
        recipientName: recipient?.name?.trim() || principal.email, reference: invitation.reference, organization: invitation.organization, recipientEmail: principal.email } as const;
      if (!invitation.manifesto || invitation.reception?.acknowledged || confirmation !== undefined) return detail;
      const manuscript = await verifiedManifestoManuscript(prisma, invitation.manifesto);
      const draftKey = "ecn-manifesto:" + createHash("sha256").update(JSON.stringify([
        principal.userId, invitation.invitationId, invitation.manifesto.digest,
      ])).digest("hex");
      return { ...detail, manifesto: { manuscript, draftKey } };
    } catch (error) {
      const reason = error instanceof LoeEntranceStatusError ? error.reason : "unavailable";
      return { ok: false, reason } as const;
    }
  }

  async function openDeliveredInvitation() {
    "use server";
    const jar = await cookies();
    const name = deliveredCredentialCookie(reference);
    const credential = jar.get(name)?.value;

    if (!validDeliveredCredential(credential)) return null;

    // Consume the temporary transport credential. Existing entrance
    // verification remains the sole admission boundary.
    jar.set(name, "", {
      ...deliveredCredentialOptions(reference), maxAge: 0,
    });

    const result = await openInvitation(credential);
    return result.ok ? { result, credential } : { result };
  }

  const hasDeliveredCredential = validDeliveredCredential(
    (await cookies()).get(deliveredCredentialCookie(reference))?.value,
  );

  return <main><LoeRecipientClient
    openInvitation={openInvitation}
    openDeliveredInvitation={openDeliveredInvitation}
    hasDeliveredCredential={hasDeliveredCredential}
  /></main>;
}
