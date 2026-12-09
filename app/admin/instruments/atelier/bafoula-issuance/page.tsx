import Link from "next/link";
import { redirect } from "next/navigation";
import { SourceAuthorityPresentation } from "@/components/instruments/source-authority/SourceAuthorityPresentation";
import { atelierPrisma } from "@/domains/instruments/atelier/db";
import { issueBafoulaEdition01, reviewBafoulaDraft } from "@/domains/instruments/studio-room/issueBafoulaEdition";
import { field, requireAtelierOperator } from "../operator";

export const dynamic = "force-dynamic";

async function issue(form: FormData) {
  "use server";
  const actor = await requireAtelierOperator();
  if (field(form, "confirmed") !== "yes") throw new Error("Confirm the reviewed issuance");
  await issueBafoulaEdition01(atelierPrisma, actor, {
    instrumentId: field(form, "instrumentId"), versionId: field(form, "versionId"),
    digest: field(form, "digest"), issuer: field(form, "issuer"), basis: field(form, "basis"),
  });
  redirect("/admin/instruments/atelier/bafoula-issuance?issued=1");
}

export default async function BafoulaIssuance({ searchParams }: { searchParams: Promise<{ issued?: string }> }) {
  await requireAtelierOperator();
  const draft = await reviewBafoulaDraft(atelierPrisma);
  const { issued } = await searchParams;
  return <main>
    <Link href="/admin/instruments/atelier">Instrument Register</Link>
    <h1>Bafoula Source Authority · Edition 01</h1>
    {issued === "1" && !draft && <p role="status">Issuance completed. Verify the issued edition before curating it.</p>}
    {!draft ? <p>No eligible Edition 01 draft is available for issuance.</p> : <>
      <p>Recipient projection SHA-256 <code>{draft.digest}</code></p>
      <SourceAuthorityPresentation projection={draft.publication} />
      <form action={issue}>
        <input name="instrumentId" type="hidden" value={draft.instrumentId} />
        <input name="versionId" type="hidden" value={draft.versionId} />
        <input name="digest" type="hidden" value={draft.digest} />
        <label>Applicable institutional issuing authority <input name="issuer" maxLength={191} required /></label>
        <label>Recorded approval reference <input name="basis" maxLength={500} required /></label>
        <label><input type="checkbox" name="confirmed" value="yes" required /> I reviewed the exact projection and confirm issuance under this authority.</label>
        <button>Issue Bafoula Source Authority Edition 01</button>
      </form>
    </>}
  </main>;
}
