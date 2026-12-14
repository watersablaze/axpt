import { notFound, redirect } from "next/navigation";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { recordPublicationDecision } from "@/domains/institutions/french-ward/publicationDecision";
import { loadStudioProfile04 } from "@/domains/institutions/french-ward/profileEdition04/studioPublication";
import { expectedProfile04Digest } from "@/domains/institutions/french-ward/profileEdition04/issuedIdentity";
import { tovRevision04, exactTovRevision04 } from "@/domains/institutions/french-ward/tovStanding";
import { field } from "../../admin/instruments/atelier/operator";

const path = "/french-ward/publication-decisions";

async function approve(action: "ISSUE_PROFILE_ED04" | "WITHDRAW_TOV_REV04", form: FormData) {
  "use server";
  const actor = await getPrincipal();
  if (!actor || field(form, "confirmed") !== "yes") notFound();
  const edition = action === "ISSUE_PROFILE_ED04" ? await loadStudioProfile04() : null;
  const digest = action === "ISSUE_PROFILE_ED04" ? edition?.publication?.digest : tovRevision04.digest;
  const target = action === "ISSUE_PROFILE_ED04" ? edition?.version.id : tovRevision04.reference;
  if (!digest || !target || digest !== field(form, "digest") || target !== field(form, "target") ||
      (action === "ISSUE_PROFILE_ED04" && (!edition || edition.version.status !== "DRAFT" || digest !== expectedProfile04Digest(edition))) ||
      (action === "WITHDRAW_TOV_REV04" && !exactTovRevision04())) throw new Error("Exact publication review required");
  await recordPublicationDecision(actor, {
    action, target, digest, evidenceReference: field(form, "evidenceReference"),
    evidenceDigest: field(form, "evidenceDigest"), reason: field(form, "reason"),
  });
  redirect(path + "?recorded=1");
}

export const dynamic = "force-dynamic";

export default async function PublicationDecisions({ searchParams }: { searchParams: Promise<{ recorded?: string }> }) {
  const actor = await getPrincipal();
  if (!actor || actor.userId !== "cmupfj29f0000l404b9w2i64v") notFound();
  const [edition, query] = await Promise.all([loadStudioProfile04(), searchParams]);
  const choices = [{
    action: "WITHDRAW_TOV_REV04" as const, label: "Approve withdrawal of TOV Revision 04",
    target: tovRevision04.reference, digest: tovRevision04.digest,
  }];
  const profile = edition?.version.status === "DRAFT" && edition.publication?.digest === expectedProfile04Digest(edition)
    ? { action: "ISSUE_PROFILE_ED04" as const, label: "Approve issuance of Profile Edition 04",
      target: edition.version.id, digest: edition.publication.digest } : null;
  return <main style={{ padding: "2rem" }}>
    <h1>French-Ward governing publication decisions</h1>
    {query.recorded && <p role="status">Governing decision recorded.</p>}
    {[...(profile ? [profile] : []), ...choices].map(item => <form key={item.action} action={approve.bind(null, item.action)}>
      <h2>{item.label}</h2>
      <p>SHA-256 <code>{item.digest}</code></p>
      <input type="hidden" name="target" value={item.target} />
      <input type="hidden" name="digest" value={item.digest} />
      <p><label>Evidence reference <input required name="evidenceReference" maxLength={191} /></label></p>
      <p><label>Evidence SHA-256 <input required name="evidenceDigest" pattern="[0-9a-f]{64}" /></label></p>
      <p><label>Decision reason <textarea required name="reason" maxLength={500} /></label></p>
      <p><label><input required type="checkbox" name="confirmed" value="yes" /> Affirm this exact governing decision</label></p>
      <button>Record decision</button>
    </form>)}
  </main>;
}
