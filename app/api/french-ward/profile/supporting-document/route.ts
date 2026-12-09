import type { PrismaClient } from "@prisma/client";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { prisma } from "@/infrastructure/db/prisma";
import { resolveInstitutionalAccessWithClient } from "@/domains/institutional-access/resolveInstitutionalAccessWithClient";
import { projectFrenchWardInstitutionalProfile } from "@/domains/institutions/french-ward/projectFrenchWardInstitutionalProfile";
import { PROFILE_DOCUMENT, readProfileDocument, retrieveProfileDocument } from "@/domains/institutions/french-ward/profileSupportingDocument";

import { currentAuthorizedProfileDocument, exactDocumentMatch, lockProfileDocument, type DocumentAuthorityClient } from "@/domains/institutions/french-ward/profileDocumentAuthorityWithClient";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow", "X-Frame-Options": "SAMEORIGIN" };
const deny = (status = 404) => new Response(null, { status, headers });

export async function GET(request: Request) {
  try {
    if (new URL(request.url).search || request.headers.has("range")) return deny(400);
    const principal = await getPrincipal(); if (!principal) return deny();
    const profile = projectFrenchWardInstitutionalProfile();
    if (profile.reference !== PROFILE_DOCUMENT.profileReference || profile.version !== PROFILE_DOCUMENT.profileVersion) return deny();
    const args = { identity: { userId: principal.userId, email: principal.email }, scope: "PROFILE_VIEW" as const, action: "VIEW" as const, resourceReference: profile.reference, resourceVersion: profile.version };
    let admittedAuthorityId: string | null = null;
    const bytes = await retrieveProfileDocument({
      authorize: async () => {
        const access = await resolveInstitutionalAccessWithClient({ client: prisma, ...args });
        return access.allowed ? access.grant.id : null;
      },
      release: async () => {
        const current = await currentAuthorizedProfileDocument(prisma);
        admittedAuthorityId = current?.authorityId ?? null;
        return current?.release ?? null;
      },
      read: d => readProfileDocument(d, process.env.BLOB_READ_WRITE_TOKEN),
      finalize: (grantId, d) => prisma.$transaction(async (tx: Pick<
          PrismaClient,
          "$queryRaw" |
          "institutionalAccessGrant" |
          "institutionalAccessEvent"
        > & DocumentAuthorityClient) => {
        await lockProfileDocument(tx);
        // Same recipient lock as existing institutional access revocation.
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${principal.userId} FOR UPDATE`;
        const now = new Date();
        const access = await resolveInstitutionalAccessWithClient({ client: tx, ...args, grantId, now });
        const current = await currentAuthorizedProfileDocument(tx);
        if (!access.allowed || !current || current.authorityId !== admittedAuthorityId || !exactDocumentMatch(current.release, d)) return false;
        await tx.institutionalAccessEvent.create({ data: { requestId: access.grant.requestId, grantId, actorUserId: principal.userId, type: "VIEWED", occurredAt: now, metadata: { action: "VIEW", resourceReference: profile.reference, resourceVersion: profile.version, supportingDocumentReference: PROFILE_DOCUMENT.reference, supportingDocumentVersion: PROFILE_DOCUMENT.version, disclosureAdmission: true, documentaryAuthorityId: current.authorityId } } });
        return true;
      }, { isolationLevel: "ReadCommitted" }),
    });
    if (!bytes) return deny();
    const body = new ArrayBuffer(bytes.byteLength); new Uint8Array(body).set(bytes);
    return new Response(body, { headers: { ...headers, "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="fw-supporting-identity.pdf"', "Content-Length": String(bytes.byteLength) } });
  } catch { return deny(503); }
}
