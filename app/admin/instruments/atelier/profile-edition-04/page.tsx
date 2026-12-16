import { establishProfile04Access } from "@/domains/institutions/french-ward/profileEdition04/studioAccess";
import { redirect } from "next/navigation";
import Link from "next/link";
import { atelierPrisma } from "@/domains/instruments/atelier/db";
import { issueEdition } from "@/domains/instruments/atelier/commands";
import { loadStudioProfile04, prepareStudioProfile04, issuedStudioProfile04, prepareProfile04FinalCorrections, profile04DraftBeforeFinalCorrections } from "@/domains/institutions/french-ward/profileEdition04/studioPublication";
import { tovRevision04Available, withdrawTovRevision04 } from "@/domains/institutions/french-ward/tovStanding";
import { field, requireAtelierOperator } from "../operator";

const path = "/admin/instruments/atelier/profile-edition-04";

async function execute(operation: "prepare" | "issue" | "withdraw" | "grant" | "amend", form: FormData) {
  "use server";
  const actor = await requireAtelierOperator();
  if (field(form, "confirmed") !== "yes") throw new Error("Explicit confirmation required");
  if (operation === "amend") await prepareProfile04FinalCorrections(actor.userId, field(form, "digest"));
  if (operation === "prepare") await prepareStudioProfile04(actor.userId);
  if (operation === "issue") {
    const edition = await loadStudioProfile04();
    if (!edition?.publication || field(form, "digest") !== edition.publication.digest) throw new Error("Exact reviewed publication required");
    await issueEdition(atelierPrisma, edition.instrument.id, 4, actor.userId, "Authenticated Edition 04 governing decision",
      edition.publication.digest, edition.publication.revision, "");
  }
  if (operation === "grant") {
    await establishProfile04Access(actor, field(form, "email"), Number(field(form, "days")), field(form, "basis"));
  }
  if (operation === "withdraw") await withdrawTovRevision04(actor.userId);
  redirect(path);
}

export const dynamic = "force-dynamic";

export default async function PublicationOperations() {
  await requireAtelierOperator();
  const [edition, issued, available] = await Promise.all([loadStudioProfile04(), issuedStudioProfile04(), tovRevision04Available()]);
  const needsAmendment = edition?.version.status === "DRAFT" && edition.publication?.digest === profile04DraftBeforeFinalCorrections.digest &&
    edition.publication.revision === profile04DraftBeforeFinalCorrections.revision;
  return <main style={{ padding: "2rem" }}>
    <h1>French-Ward publication operations</h1>
    <h2>Institutional Profile · Edition 04</h2>
    <p>{issued ? `Issued · ${issued.digest}` : edition?.publication ? `Draft · ${edition.publication.digest}` : "Draft preparation required"}</p>
    {edition?.publication && <nav aria-label="Edition 04 previews">
      {edition.version.status === "DRAFT" && !needsAmendment && <p>
        <Link href={`${path}/preview?digest=${encodeURIComponent(edition.publication.digest)}`}>Preview Institutional Experience</Link>
      </p>}
      <p><Link href={`${path}/preview?digest=${encodeURIComponent(edition.publication.digest)}&view=documentary`}>Preview Documentary View</Link></p>
    </nav>}
    {needsAmendment && <form action={execute.bind(null, "amend")}>
      <input type="hidden" name="digest" value={profile04DraftBeforeFinalCorrections.digest} />
      <label><input type="checkbox" name="confirmed" value="yes" required /> Preserve this revision in the audit record and prepare the approved final editorial corrections</label>{" "}
      <button>Prepare approved amendment</button>
    </form>}
    {!issued && !needsAmendment && <form action={execute.bind(null, edition?.publication ? "issue" : "prepare")}>
      <input type="hidden" name="digest" value={edition?.publication?.digest ?? ""} />
      <label><input type="checkbox" required name="confirmed" value="yes" /> Confirm exact Edition 04 operation</label>{" "}
      <button>{edition?.publication ? "Execute authorized issuance" : "Prepare exact draft"}</button>
    </form>}
    {issued && <form action={execute.bind(null, "grant")}>
      <h3>Exact Edition 04 recipient grant</h3>
      <p><label>Existing canonical email <input type="email" name="email" required /></label></p>
      <p><label>Access days <input type="number" name="days" min="1" max="30" required /></label></p>
      <p><label>Approved grant basis <input name="basis" maxLength={500} required /></label></p>
      <label><input type="checkbox" required name="confirmed" value="yes" /> Confirm separately authorized access</label>{" "}
      <button>Establish Edition 04 access</button>
    </form>}
    <h2>Transaction Overview · Revision 04</h2>
    <p>{available ? "Available" : "Unavailable"}</p>
    {available && <form action={execute.bind(null, "withdraw")}>
      <label><input type="checkbox" required name="confirmed" value="yes" /> Confirm execution of the recorded governing withdrawal</label>{" "}
      <button>Execute authorized withdrawal</button>
    </form>}
  </main>;
}
