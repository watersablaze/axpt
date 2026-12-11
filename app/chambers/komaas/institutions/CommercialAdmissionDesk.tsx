import { CommercialPreparationFields } from "./CommercialPreparationFields";
import Link from "next/link";
import { AdmissionEvidenceFields } from "./AdmissionEvidenceFields";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import composition from "../relationship-workspace.module.css";
import {
  admitCommercialIntroduction, loadCommercialIntroductions, prepareCommercialIntroduction,
} from "@/domains/institutions/french-ward/commercial/loe/komaasCommercialIntroductions";
import styles from "./admission-desk.module.css";

export async function CommercialAdmissionDesk({ query, embedded = false }: {
  query: { prepare?: string; record?: string; result?: string };
  embedded?: boolean;
}) {
  const base = embedded ? "/french-ward/home?module=loe&desk=admission" : "/chambers/komaas/institutions";
  const recordPrefix = base + (embedded ? "&record=" : "?record=");
  const workspace = await loadCommercialIntroductions();
  if (embedded && !workspace.review) notFound();
  const preparing = (embedded ? workspace.directPrepare : workspace.prepare) && query.prepare === "1";
  const selected = workspace.records.find(record => record.id === query.record)
    ?? (workspace.review && !preparing ? workspace.records.find(record => !record.admitted) ?? workspace.records[0] : undefined);
  async function prepare(data: FormData) {
    "use server";
    const id = await prepareCommercialIntroduction(data, embedded);
    revalidatePath("/chambers/komaas/institutions");
    redirect(recordPrefix + encodeURIComponent(id));
  }
  async function admit(data: FormData) {
    "use server";
    const preparationId = data.get("preparationId");
    if (typeof preparationId !== "string") return;
    let memberId: string;
    try {
      ({ memberId } = await admitCommercialIntroduction(data));
    } catch (error) {
      if (!embedded) throw error;
      const code = error instanceof Error ? error.message : "";
      const identityConflict = [
        "COMMERCIAL_CANONICAL_PARTY_MISMATCH", "COMMERCIAL_INSTITUTION_AMBIGUOUS",
        "COMMERCIAL_INSTITUTION_ALREADY_EXISTS_SELECT_IT",
      ].includes(code);
      redirect(recordPrefix + encodeURIComponent(preparationId) + "&result=" + (identityConflict ? "identity" : "unconfirmed"));
    }
    revalidatePath("/chambers/komaas/institutions");
    revalidatePath("/chambers/komaas");
    revalidatePath("/french-ward/home");
    if (embedded && workspace.directPrepare) {
      redirect("/french-ward/home?module=loe&institution=" + encodeURIComponent(memberId));
    }
    redirect(recordPrefix + encodeURIComponent(preparationId) + "&result=admitted");
  }
  return <section className={styles.introductionDesk} aria-label="Commercial admission desk">
    <header className={styles.header}>
      <div><h2>Commercial institution introductions</h2><p>Review the preparation, resolve institutional identity and record the evidence supporting admission to the coordination directory.</p></div>
      <Link href={!embedded && workspace.prepare ? "/chambers/komaas" : "/french-ward/home?module=loe"}>{!embedded && workspace.prepare ? "Return to Chamber" : "Return to LOE desk"}</Link>
    </header>
    {(embedded ? workspace.directPrepare : workspace.prepare) && !preparing && <Link className={composition.primary} href={base + (embedded ? "&prepare=1" : "?prepare=1")}>New commercial introduction</Link>}
    {preparing && <form className={styles.introductionForm} action={prepare}>
      <h2>Prepare a commercial introduction</h2>
      <CommercialPreparationFields />
      <div className={composition.actions}>
        <button className={composition.primary} type="submit">Save for French-Ward review</button>
        <Link href={base}>Return to register</Link>
      </div>
    </form>}
    {!preparing && !workspace.records.length && <p>No introductions recorded.</p>}
    {!preparing && workspace.records.length > 0 && <div className={styles.workspace}>
    <nav className={styles.queue} aria-label="Commercial introductions register">
      <h3>Preparation register</h3>
      {workspace.records.map(record => <Link key={record.id} href={recordPrefix + encodeURIComponent(record.id)}
        aria-current={selected?.id === record.id ? "page" : undefined}>
        <strong>{record.name}</strong>
        <span>{record.admitted ? "Admitted for coordination" : "Awaiting admission review"}</span>
      </Link>)}
    </nav>
    <div className={styles.records}>
    {!preparing && (selected ? [selected] : workspace.records).map(record => <article key={record.id} className={styles.record}>
      <h2>{record.name}</h2><p>{record.jurisdiction} · {record.admitted ? "Admitted for coordination" : "Awaiting admission review"}</p>
      {record.admitted && <p className={styles.confirmation} role="status">{query.result === "admitted" && query.record === record.id ? "Admission recorded. " : ""}The institution is in the coordination directory. An authorized officer can now originate an LOE, or the Chamber can nominate a recipient. Commercial qualification remains a separate review.</p>}
      {!record.admitted && query.record === record.id && query.result === "identity" && <p role="alert">Institutional identity could not be matched. Review the canonical institution selection before trying again.</p>}
      {!record.admitted && query.record === record.id && query.result === "unconfirmed" && <p role="alert">Admission was not confirmed. Check your authority and evidence details, then reopen the preparation to check its standing before retrying.</p>}
      <h3>Originating preparation</h3>
      <p>{record.context}</p>
      {!selected && workspace.prepare && <Link href={"/chambers/komaas/institutions?record=" + encodeURIComponent(record.id)}>Open relationship</Link>}
      {record.representativeName && <p>Representative: {record.representativeName}
        {record.representativeCapacity ? " · " + record.representativeCapacity : ""}</p>}
      {workspace.review && !workspace.register && !record.admitted && <p>Institutional registration authority required for admission.</p>}
      {workspace.register && !record.admitted && <form className={styles.introductionForm} action={admit}>
        <input type="hidden" name="preparationId" value={record.id} />
        <fieldset><legend>Institutional identity</legend>
        <p>Match the preparation to its canonical institution. Register a new coordination-only institution if a matching record does not exist.</p>
        <label>Canonical institution
          <select name="partySelection" required defaultValue={workspace.parties.some(p => p.displayName.trim().toLowerCase() === record.name.toLowerCase()) ? workspace.parties.find(p => p.displayName.trim().toLowerCase() === record.name.toLowerCase())?.id : "CREATE_NEW"}>
            <option value="CREATE_NEW">Register new coordination-only institution</option>
            {workspace.parties.map(party => <option key={party.id} value={party.id}>{party.displayName}</option>)}
          </select>
        </label></fieldset>
        <AdmissionEvidenceFields />
        <fieldset><legend>Admission decision</legend>
          <p>Confirm the relationship for institutional coordination and subsequent nomination.</p>
          <button className={styles.primary} type="submit">Admit to coordination directory</button>
        </fieldset>
      </form>}
    </article>)}
    </div></div>}
  </section>;
}
