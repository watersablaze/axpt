import Link from "next/link";
import { redirect } from "next/navigation";
import NativePublication from "../../../../instruments/review/[id]/[edition]/NativePublication";
import { standingScoNativeEdition } from "@/domains/institutions/french-ward/standingScoNativeEdition";
import { createDocumentaryInstrument } from "@/domains/instruments/atelier/commands";
import { atelierPrisma as prisma } from "@/domains/instruments/atelier/db";
import { atelierRegister, atelierWorkspace } from "@/domains/instruments/atelier/paths";
import { requireAtelierOperator } from "../operator";

const preview = atelierRegister + "/standing-sco";
export const dynamic = "force-dynamic";

async function prepare() {
  "use server";
  const actor = await requireAtelierOperator();
  const source = standingScoNativeEdition();
  let id: string;
  try {
    const record = await createDocumentaryInstrument(prisma, actor.userId, source.reference, source.title, source.origin, source.blocks);
    id = record.id;
  } catch {
    redirect(preview + "?status=failed");
  }
  redirect(atelierWorkspace(id, source.edition));
}

export default async function StandingScoPreview({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireAtelierOperator();
  const source = standingScoNativeEdition();
  const existing = await prisma.institutionalInstrument.findUnique({ where: { reference: source.reference }, select: { id: true } });
  const { status } = await searchParams;
  return <>
    <section aria-label="Standing SCO operator review">
      <p>Standing indicative commercial proposition · Edition 01</p>
      <p>Canonical commercial digest <code>{source.digest}</code></p>
      {status === "failed" && <p role="alert">Draft preparation could not be confirmed. Check the Instrument Register.</p>}
      {existing ? <Link href={atelierWorkspace(existing.id, source.edition)}>Open existing instrument</Link>
        : <form action={prepare}><button type="submit">Establish Edition 01 draft</button></form>}
    </section>
    <NativePublication content={{ ...source, supportingDocument: null }} profile="FORMAL" previewBack={atelierRegister} />
  </>;
}
