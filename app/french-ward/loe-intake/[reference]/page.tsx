import { LoeInstrument } from "../LoeInstrument";
import { createHash } from "node:crypto";
import { notFound, redirect } from "next/navigation";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { prisma } from "@/infrastructure/db/prisma";
import { getSessionFromCookie } from "@/lib/auth/session";
import { isLoeRuntimeEnabled } from "@/domains/institutions/french-ward/commercial/loe/loeRuntimeBoundary";
import { LoeEntranceStatusError, resolveLoeRecipientEntranceWithClient } from "@/domains/institutions/french-ward/commercial/loe/resolveLoeRecipientEntranceWithClient";
import LoeRecipientClient from "./LoeRecipientClient";

export const dynamic = "force-dynamic";

export default async function LoeRecipientPage({ params }: { params: Promise<{ reference: string }> }) {
  if (!isLoeRuntimeEnabled()) notFound();
  const { reference } = await params;
  if (!/^LOE-[a-f0-9-]{36}$/i.test(reference)) notFound();
  if (!(await getSessionFromCookie())?.userId) {
    redirect("/login?next=" + encodeURIComponent("/french-ward/loe-intake/" + reference));
  }

  async function openInvitation(credential: string) {
    "use server";
    if (!isLoeRuntimeEnabled()) return { ok: false, reason: "unavailable" } as const;
    if (typeof credential !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(credential)) return { ok: false, reason: "invalid" } as const;
    const session = await getSessionFromCookie();
    const principal = await getPrincipal();
    if (!session?.persistedSessionId || !principal ||
        session.userId !== principal.userId || session.persistedSessionId !== principal.sessionId) return { ok: false, reason: "signIn" } as const;
    try {
      const invitation = await resolveLoeRecipientEntranceWithClient({
        client: prisma, sessionId: session.persistedSessionId,
        reference, recipientUserId: principal.userId, email: principal.email,
        credentialHash: createHash("sha256").update(credential).digest("hex"),
      });
      return { ok: true, reference: invitation.reference, organization: invitation.organization, recipientEmail: principal.email } as const;
    } catch (error) {
      const reason = error instanceof LoeEntranceStatusError ? error.reason : "unavailable";
      return { ok: false, reason } as const;
    }
  }

  return <main><LoeInstrument><LoeRecipientClient openInvitation={openInvitation} /></LoeInstrument></main>;
}
