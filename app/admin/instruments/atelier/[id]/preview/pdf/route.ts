import { atelierEditionNumber } from "@/domains/instruments/atelier/paths";
import { atelierPrisma as prisma } from "@/domains/instruments/atelier/db";
import { getEdition } from "@/domains/instruments/atelier/commands";
import { documentHeaders, readDocument } from "@/domains/instruments/atelier/document";
import { requireAtelierOperator } from "../../../operator";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireAtelierOperator();
  const { id } = await params;
  const number = atelierEditionNumber(new URL(_request.url).searchParams.get("edition") ?? undefined);
  if (!number) return new Response(null, { status: 404, headers: documentHeaders });
  const edition = await getEdition(prisma, id, number);
  const document = edition?.document;
  if (!document?.uri || !document.contentHash) return new Response(null, { status: 404, headers: documentHeaders });
  try {
    const bytes = await readDocument(document.uri, document.contentHash);
    return new Response(bytes, { status: bytes ? 200 : 404, headers: documentHeaders });
  } catch {
    return new Response(null, { status: 503, headers: documentHeaders });
  }
}
