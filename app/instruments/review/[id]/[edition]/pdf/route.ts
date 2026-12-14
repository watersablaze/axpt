import { getPrincipal } from "@/domains/auth/getPrincipal";
import { resolveInstitutionalAccessWithClient } from "@/domains/institutional-access/resolveInstitutionalAccessWithClient";
import { getEdition, isIssued, editionResource } from "@/domains/instruments/atelier/commands";
import { readDocument, documentHeaders } from "@/domains/instruments/atelier/document";
import { atelierRecipient, atelierRecipientPattern } from "@/domains/instruments/atelier/paths";
import { atelierPrisma as prisma } from "@/domains/instruments/atelier/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const deny = (status: number) => new Response(null, { status, headers: documentHeaders });

export async function GET(_request: Request, { params }: { params: Promise<{ id: string; edition: string }> }) {
  const actor = await getPrincipal();
  if (!actor?.userId || !actor.email) return deny(401);
  const { id, edition } = await params;
  const number = Number(edition);
  if (!atelierRecipientPattern.test(atelierRecipient(id, number)) || edition !== String(number)) return deny(404);
  const query = { client: prisma, identity: actor, ...editionResource(id, number), action: "VIEW" } as const;
  const access = await resolveInstitutionalAccessWithClient(query);
  if (!access.allowed) return deny(404);

  try {
    const record = await getEdition(prisma, id, number);
    const document = record?.document;
    if (!record || (record.instrument.reference === "FW-PROFILE-2026-001" && number === 4) ||
        !isIssued(record) || !document?.uri || !document.contentHash) return deny(404);
    const bytes = await readDocument(document.uri, document.contentHash);
    if (!bytes) return deny(404);
    const current = await resolveInstitutionalAccessWithClient({ ...query, grantId: access.grant.id });
    if (!current.allowed) return deny(404);
    return new Response(bytes, { headers: documentHeaders });
  } catch {
    return deny(503);
  }
}
