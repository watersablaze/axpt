import Link from "next/link";
import { revalidatePath } from "next/cache";
import {
  admitCommercialIntroduction, loadCommercialIntroductions, prepareCommercialIntroduction,
} from "@/domains/institutions/french-ward/commercial/loe/komaasCommercialIntroductions";
import styles from "../../rehearsal/komaas-matters.module.css";

export const dynamic = "force-dynamic";

export default async function CommercialIntroductionsPage() {
  const workspace = await loadCommercialIntroductions();
  async function prepare(data: FormData) {
    "use server";
    await prepareCommercialIntroduction(data);
    revalidatePath("/chambers/komaas/institutions");
  }
  async function admit(data: FormData) {
    "use server";
    await admitCommercialIntroduction(data);
    revalidatePath("/chambers/komaas/institutions");
    revalidatePath("/chambers/komaas");
  }
  return <main className={styles.introductionDesk}>
    <Link href={workspace.prepare ? "/chambers/komaas" : "/french-ward/home"}>← Return to workspace</Link>
    <h1>Commercial institution introductions</h1>
    {workspace.prepare && <form className={styles.introductionForm} action={prepare}>
      <label>Canonical institution name <input name="name" maxLength={200} required /></label>
      <label>Jurisdiction <input name="jurisdiction" maxLength={120} required /></label>
      <label>Introduction context <textarea name="context" maxLength={3000} required /></label>
      <label>Representative name <input name="representativeName" maxLength={160} /></label>
      <label>Representative capacity <input name="representativeCapacity" maxLength={160} /></label>
      <button type="submit">Save for French-Ward review</button>
    </form>}
    {!workspace.records.length && <p>No introductions recorded.</p>}
    {workspace.records.map(record => <article key={record.id}>
      <h2>{record.name}</h2><p>{record.jurisdiction} · {record.admitted ? "Admitted" : "Awaiting admission review"}</p>
      <p>{record.context}</p>
      {record.representativeName && <p>Representative: {record.representativeName}
        {record.representativeCapacity ? " · " + record.representativeCapacity : ""}</p>}
      {workspace.review && !workspace.register && !record.admitted && <p>Institutional registration authority required for admission.</p>}
      {workspace.register && !record.admitted && <form className={styles.introductionForm} action={admit}>
        <input type="hidden" name="preparationId" value={record.id} />
        <label>Institutional identity
          <select name="partySelection" required defaultValue={workspace.parties.some(p => p.displayName.trim().toLowerCase() === record.name.toLowerCase()) ? workspace.parties.find(p => p.displayName.trim().toLowerCase() === record.name.toLowerCase())?.id : "CREATE_NEW"}>
            <option value="CREATE_NEW">Register new coordination-only institution</option>
            {workspace.parties.map(party => <option key={party.id} value={party.id}>{party.displayName}</option>)}
          </select>
        </label>
        <fieldset>
          <legend>Supporting institutional evidence</legend>
          <label>Evidence kind <select name="evidenceType" required defaultValue="ATTESTATION">
            <option value="DOCUMENT">Document at controlled custody location</option>
            <option value="EXTERNAL_RECORD">Attributable correspondence / external record</option>
            <option value="ATTESTATION">Institutional attestation entered here</option>
          </select></label>
          <label>Evidence title <input name="evidenceTitle" required maxLength={200} /></label>
          <label>Source author / attesting individual <input name="evidenceOriginator" required maxLength={200} /></label>
          <label>Original source date <input type="date" name="evidenceDate" required /></label>
          <label>Exact attestation or correspondence text (required for attestation)
            <textarea name="evidenceContent" maxLength={12000} />
          </label>
          <label>Controlled source URI (required for document, or external record without full text)
            <input name="evidenceUri" maxLength={2000} />
          </label>
          <label>Source bytes SHA-256 (required for document, or external record without full text)
            <input name="evidenceSha256" maxLength={64} minLength={64} pattern="[A-Fa-f0-9]{64}" />
          </label>
          <p>For a document, supply the real custody URI and source-byte SHA-256 verified by the reviewer. For attributable correspondence, paste its exact text or provide custody URI and source digest. For an attestation, enter the actual statement. The server hashes recorded text; this form does not upload files or verify external bytes.</p>
        </fieldset>
        <button type="submit">Admit to LOE coordination directory</button>
      </form>}
    </article>)}
  </main>;
}
