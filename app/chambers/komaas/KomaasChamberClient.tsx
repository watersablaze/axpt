"use client";
import { matterForDisplayEntry, parseNomination, type KomaasLoeMatter, type NominationInput } from "@/domains/institutions/french-ward/commercial/loe/loeApplicationContract";
import { komaasLoePassage } from "@/domains/institutions/french-ward/commercial/loe/komaasLoePassage";
import composition from "./relationship-workspace.module.css";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { RelationshipDialog } from "./RelationshipDialog";
import { CommercialPreparationDialog } from "./CommercialPreparationDialog";
import { RoyalIntroductionEditor } from "./RoyalIntroductionEditor";
import { RelationshipContributions } from "./RelationshipContributions";
import type { RelationshipContribution } from "@/domains/instruments/access/komaasRelationshipContributionContract";
import type { RoyalIntroductionSave, RoyalIntroductionRecord } from "@/domains/instruments/access/komaasRoyalIntroductionContract";
import { SharedChamberShell } from "../../../src/components/chambers/SharedChamberShell";
import { KomaasHomeStage } from "../rehearsal/KomaasHomeStage";
import { KomaasNetworkStage, KomaasNetworkInspector, KOMAAS_NETWORK_ENTRIES, type KomaasNetworkEntry } from "../rehearsal/KomaasNetworkStage";
import { KomaasMattersStage, type KomaasPreparation } from "../rehearsal/KomaasMattersStage";
import styles from "../rehearsal/rehearsal.module.css";
export default function KomaasChamberClient({ loeMatters = null, nominationPreview = false, royalIntroductions = {}, saveRoyalIntroduction, nominator, accountName, canExamineExpressions = false, saveCommercial, pendingCommercial = [], frenchWardLoe = false, canOriginate = false, contributions = {}, saveContribution }: {
  loeMatters?: readonly KomaasLoeMatter[] | null;
  nominationPreview?: boolean;
  royalIntroductions?: Record<string, RoyalIntroductionRecord>;
  saveRoyalIntroduction?: RoyalIntroductionSave;
  nominator?: string;
  accountName?: string;
  canExamineExpressions?: boolean;
  frenchWardLoe?: boolean;
  canOriginate?: boolean;
  contributions?: Record<string, RelationshipContribution[]>;
  saveContribution?: (memberId: string, text: string, requestId: string) => Promise<void>;
  saveCommercial?: (data: FormData) => Promise<string>;
  pendingCommercial?: readonly { id: string; name: string }[];
}) {
  const router = useRouter();
  const [preparations, setPreparations] = useState<Record<string,KomaasPreparation>>({});
  async function nominate(input:NominationInput) {
    const response = await fetch("/api/chambers/komaas/loe/nominate", {
      method:"POST", credentials:"same-origin", headers:{"Content-Type":"application/json"},
      body:JSON.stringify(parseNomination(input)), cache:"no-store"
    });
    if (!response.ok) throw new Error("LOE_NOMINATION_NOT_CONFIRMED");
    const result: { reference: string; state: string } = await response.json();
    router.refresh();
    return result;
  }
  const [welcomeDismissed, setWelcomeDismissed] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [referenceOpened, setReferenceOpened] = useState(false);
  function onSelect(id: string) { setSelectedId(id); setReferenceOpened(true); }
  const [introductions, setIntroductions] = useState(royalIntroductions);
  const canonical = loeMatters ?? [];
  const byEntry = new Map(canonical.map(matter => [matter.displayEntryId, matter]));
  const normalized = (name: string) => name.trim().replace(/\s+/g, " ").toLocaleLowerCase("en");
  const dynamicNames = new Set(canonical.filter(matter => matter.displayEntryId.startsWith("member:"))
    .map(matter => normalized(matter.displayName)));
  const entries: KomaasNetworkEntry[] = [
    ...KOMAAS_NETWORK_ENTRIES.filter(item => item.kind !== "ASSET_GROUP" || byEntry.has(item.id) ||
      !dynamicNames.has(normalized(item.name))).map(item => introductions[item.id] ? {
      ...item, name: introductions[item.id].details.name, title: introductions[item.id].details.title,
      territory: introductions[item.id].details.jurisdiction || item.territory,
    } : item),
    ...(loeMatters ?? []).filter(matter => matter.displayEntryId.startsWith("member:")).map(matter => ({
      id: matter.displayEntryId, kind: "ASSET_GROUP" as const, name: matter.displayName,
      territory: "", sourcePosture: "Institutional coordination register", qualification: "Admitted coordination member",
      coordinationAction: "Coordinate LOE nomination under the applicable authority", proposedCarats: null,
      product: null, loeStatus: "NOT_ISSUED" as const, evidence: "Canonical coordination member record",
    })),
    ...Object.values(introductions).filter(record => !KOMAAS_NETWORK_ENTRIES.some(item => item.id === record.slot)).map(record => ({
      id: record.slot, kind: "ROYAL_INTRODUCTION" as const, name: record.details.name, title: record.details.title,
      territory: record.details.jurisdiction, sourcePosture: "Introduction preparation register",
      qualification: record.details.standing === "CLOSED" ? "Closed" : "Preparation record",
      coordinationAction: "Open the saved introduction", proposedCarats: null,
      product: null, loeStatus: "NOT_APPLICABLE" as const, evidence: "Recorded introduction preparation",
    })),
  ];
  const preparationByEntry = new Map<string, string>();
  for (const preparation of pendingCommercial) {
    const match = entries.find(item => item.kind === "ASSET_GROUP" && !byEntry.has(item.id) &&
      !preparationByEntry.has(item.id) && normalized(item.name) === normalized(preparation.name));
    const id = match?.id ?? "preparation:" + preparation.id;
    preparationByEntry.set(id, preparation.id);
    if (!match) entries.push({
      id, kind: "ASSET_GROUP", name: preparation.name, territory: "",
      sourcePosture: "Commercial introduction register", qualification: "Awaiting admission",
      coordinationAction: "French-Ward must review the preparation", proposedCarats: null,
      product: null, loeStatus: "NOT_ISSUED", evidence: "Recorded commercial preparation",
    });
  }
  const relationships = entries.map(item => {
    const matter = byEntry.get(item.id);
    const introduction = introductions[item.id];
    if (nominationPreview) return { ...item, qualification: "Administrative preview",
      currentLoeLabel: undefined, actionHeading: "Administrative preview" as const,
      recordParticulars: item.kind === "ROYAL_INTRODUCTION" && !introduction,
      coordinationAction: "Open in Matters to review the presentation." };
    if (introduction) return { ...item,
      actionHeading: introduction.details.standing === "PREPARATION" && saveRoyalIntroduction
        ? "Your next action" as const : introduction.details.standing === "READY" || introduction.details.standing === "PREPARATION"
          ? "Awaiting another participant" as const : "Recorded milestone" as const,
      qualification: { PREPARATION: "In preparation", READY: "Ready for introduction", INTRODUCED: "Introduced", CLOSED: "Closed" }[introduction.details.standing],
      coordinationAction: { PREPARATION: saveRoyalIntroduction ? "Open in Matters to edit particulars and record consent." : "Await the coordinator’s particulars and consent record.", READY: "Await the participants’ introduction. Open in Matters to inspect the record.", INTRODUCED: "Open in Matters to review the continuing relationship.", CLOSED: "Open in Matters to view the closed record." }[introduction.details.standing],
    };
    if (!matter && item.kind === "ROYAL_INTRODUCTION") return { ...item,
      recordParticulars: Boolean(saveRoyalIntroduction),
      actionHeading: saveRoyalIntroduction ? "Your next action" as const : "Awaiting another participant" as const,
      coordinationAction: saveRoyalIntroduction ? "Record particulars in Matters." : "Await the coordinator’s record of particulars and consent.",
    };
    if (!matter) return item.kind === "ASSET_GROUP" ? { ...item, currentLoeLabel: preparationByEntry.has(item.id) ? "Awaiting admission" : "Introduction unresolved",
      actionHeading: !preparationByEntry.has(item.id) && saveCommercial ? "Your next action" as const : "Awaiting another participant" as const,
      coordinationAction: preparationByEntry.has(item.id) ? "French-Ward must review the preparation" :
        saveCommercial ? "Open in Matters and prepare the commercial introduction." : "Await the coordinator’s commercial introduction." } : item;
    const passage = komaasLoePassage(matter);
    const latest = matter.receipts?.[0];
    const standing = passage === "received" ? "Submission received"
      : latest?.invitationStatus === "REVOKED" ? "Invitation revoked"
      : latest?.invitationStatus === "EXPIRED" ? "Invitation expired"
      : passage === "recipient" ? "Invitation issued" : passage === "review" ? "Awaiting French-Ward review" : passage === "nominate" ? "Ready for nomination" : "Nomination unavailable";
    return { ...item, name: matter.displayName, qualification: "Admitted for coordination · Commercial qualification separate",
      currentLoeLabel: standing,
      actionHeading: passage === "nominate" ? "Your next action" as const :
        passage === "recipient" || passage === "review" ? "Awaiting another participant" as const : "Recorded milestone" as const,
      coordinationAction: {
        received: "Open Matters to inspect recorded receipts.", recipient: "Designated recipient must submit the expression",
        review: "French-Ward must review and authorize issuance", nominate: "Open Matters and prepare the LOE nomination.",
        inactive: "Open Matters to inspect the standing and any recorded receipts.",
      }[passage],
    };
  });
  const operational = relationships.filter(item => introductions[item.id] ||
    preparationByEntry.has(item.id) || item.id.startsWith("member:") || byEntry.get(item.id)?.receipts?.length);
  const referenceEntries = relationships.filter(item => !operational.includes(item));
  const matters = operational.filter(item => item.kind === "ASSET_GROUP" &&
    (preparationByEntry.has(item.id) || byEntry.get(item.id)?.receipts?.length));
  const entry = operational.find(item => item.id === selectedId)
    ?? matters[0] ?? operational[0] ?? relationships[0];
  const selectedReference = referenceEntries.find(item => item.id === selectedId);
  const explicitEntry = selectedReference && referenceOpened ? selectedReference : entry;
  const matterEntries = [explicitEntry, ...operational.filter(item => item.id !== explicitEntry.id)];

  const saveIntroduction: RoyalIntroductionSave | undefined = saveRoyalIntroduction && !nominationPreview ? async input => {
    const saved = await saveRoyalIntroduction(input);
    setIntroductions(records => ({ ...records, [saved.slot]: saved }));
    return saved;
  } : undefined;
  const selectedMatter = matterForDisplayEntry(loeMatters ?? [], explicitEntry.id);
  const receipts = selectedMatter?.receipts;
  const awareness = (["nominate", "review", "recipient", "received"] as const).map(passage => ({
    label: { nominate: "Coordinator action", review: "Awaiting French-Ward", recipient: "Awaiting recipient", received: "Expressions received" }[passage],
    ids: canonical.filter(matter => operational.some(item => item.id === matter.displayEntryId) &&
      komaasLoePassage(matter) === passage).map(matter => matter.displayEntryId),
  }));

  return <div className={styles.rehearsalRoot}><SharedChamberShell
    identity={{authenticatedAccountName: nominationPreview
      ? undefined : accountName,
      chamberName:"Komaas Network",chamberKind:"Coordinating Chamber",representedInstitution:"Komaas Network",actorCapacityLabel:nominationPreview ? "Administrator draft preview" : "Institutional coordination",postureLabel:nominationPreview ? "PREVIEW" : loeMatters?.some(matter => matter.canNominate) || saveRoyalIntroduction || canOriginate ? "COORDINATION" : "READ ONLY"}}
    places={[{key:"home",label:"Home"},{key:"network",label:"Network"},{key:"matters",label:"Matters"}]}
    directoryCompanion={navigate => <section className={composition.announcement} aria-label="Chamber Voice">
      <h2><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M3 9h5l10-5v16L8 15H3zM7 15l2 6h3l-2-6M21 8v8"/></svg> Chamber Voice</h2>
      <p className={composition.guidanceLabel}>GUIDANCE FOR YOU</p>
      <button type="button" className={composition.secondary} onClick={()=>{navigate("home");requestAnimationFrame(()=>document.getElementById("institutional-passage")?.scrollIntoView({block:"start"}));}}>Review how to onboard your network</button><p>Explore how your introductions develop into continuing relationships.</p>
      {nominationPreview ? <a className={composition.secondary} href="/manifesto-reading">Read the Eco-Nommo Manifesto →</a> : <p>Eco-Nommo Manifesto · reading access pending institutional connection.</p>}
      <div className={composition.foundationRail}><p className={composition.guidanceLabel}>OUR FOUNDATION</p><strong>Foundational Partnership Agreement</strong><p>The governing foundation of our partnership.</p><p>KG-FWI-PA-2026-001</p><small>Document access pending authoritative connection.</small></div>
      <strong>{explicitEntry.actionHeading ?? (nominationPreview ? "Administrative preview" : "Recorded milestone")}</strong>
      <p>{operational.length ? explicitEntry.coordinationAction : "New relationships and recorded work will appear here."}</p>
      {frenchWardLoe && <a className={composition.secondary} href="/french-ward/home?module=loe">Open Letters of Expression</a>}
      {operational.length > 0 && <button type="button" className={composition.secondary} onClick={() => navigate("matters")}>Open in Matters</button>}
    </section>}
    stageByPlace={{home:<KomaasHomeStage participantName={accountName} welcomeDismissed={welcomeDismissed} dismissWelcome={() => setWelcomeDismissed(true)} preview={nominationPreview} entries={matters} awareness={awareness} admittedCount={new Set(canonical.map(matter => matter.memberId)).size} onSelect={onSelect}/>,
      network:<KomaasNetworkStage entries={operational} referenceEntries={referenceEntries} selectedId={explicitEntry.id} onSelect={onSelect} creation={openMatter => <>
        {canOriginate && <a className={composition.primary} href="/french-ward/home?module=loe&amp;desk=admission&amp;prepare=1">Prepare institutional relationship</a>}
        {nominationPreview && <RelationshipDialog title="New Introduction">{close => <IntroductionSpecimen close={close}/>}</RelationshipDialog>}
        {!nominationPreview && saveCommercial && <CommercialPreparationDialog save={nominationPreview ? undefined : saveCommercial} preview={nominationPreview} />}
        {!nominationPreview && saveIntroduction && <RelationshipDialog title="New Institutional Introduction">
          {close => <RoyalIntroductionEditor slot={null} save={saveIntroduction} preview={nominationPreview}
            onReturn={close} onOpen={id => { close(); openMatter(id); }} />}
        </RelationshipDialog>}
      </>}/>,matters:<>
      {!operational.length && !referenceOpened ?
        <section className={composition.voice}><h2>No active matters</h2><p>Start a relationship or open an existing record in Network.</p>
          {frenchWardLoe && <a href="/french-ward/home?module=loe">Open Letters of Expression</a>}</section> :
      <KomaasMattersStage entries={matterEntries} key={explicitEntry.id} selectedId={explicitEntry.id} onSelect={onSelect}
        loeMatters={loeMatters} preparations={preparations}
        onUpdate={(id,value)=>setPreparations(old=>({...old,[id]:value}))}
        presentationPreview={nominationPreview} onNominate={loeMatters===null || nominationPreview ? undefined : nominate}
        commercialAction={preparationByEntry.has(explicitEntry.id)
          ? <a href={"/chambers/komaas/institutions?record=" + encodeURIComponent(preparationByEntry.get(explicitEntry.id)!)}>Inspect preparation</a>
          : explicitEntry.kind === "ASSET_GROUP" && !selectedMatter && saveCommercial && !nominationPreview
            ? <CommercialPreparationDialog name={explicitEntry.name} save={saveCommercial} /> : undefined}
        nominator={nominator}
        royalIntroduction={introductions[explicitEntry.id]} saveRoyalIntroduction={saveIntroduction}/>}
      {selectedMatter && <section className={composition.voice} aria-label="Relationship overview">
        <h2>Relationship overview</h2>
        <p><strong>{explicitEntry.name}</strong></p>
        {explicitEntry.currentLoeLabel && <p>{explicitEntry.currentLoeLabel}</p>}
        {explicitEntry.coordinationAction && <p>{explicitEntry.coordinationAction}</p>}
        {receipts?.length === 0 && <p>No LOE receipts recorded for this institution.</p>}
        {receipts && receipts.length > 0 && (
          <details id="loe-receipts">
            <summary>Documentary history</summary>
            <ol>
              {receipts.flatMap(receipt => [
                { ...receipt.nomination, label: "Nomination recorded", examination: false },
                ...(receipt.invitation ? [{ ...receipt.invitation, label: receipt.invitationStatus === "REVOKED"
                  ? "Invitation issued · now revoked" : receipt.invitationStatus === "EXPIRED"
                    ? "Invitation issued · now expired" : "Invitation issued", examination: false }] : []),
                ...(receipt.submission ? [{ ...receipt.submission, label: "Expression received", examination: true }] : []),
              ]).sort((left, right) => left.occurredAt.localeCompare(right.occurredAt) ||
                left.reference.localeCompare(right.reference)).map(event => (
                <li key={event.reference}>
                  <time dateTime={event.occurredAt}>{event.occurredAt.slice(0, 10)}</time>
                  {" · "}{event.label} · {event.reference}
                  {event.examination && canExamineExpressions && !nominationPreview && <> · <a
                    href={`/chambers/komaas/expressions/${encodeURIComponent(event.reference)}`}>Examine Expression</a></>}
                </li>
              ))}
            </ol>
          </details>
        )}
      </section>}
      {selectedMatter && saveContribution && !nominationPreview &&
        <RelationshipContributions
          key={selectedMatter.memberId}
          memberId={selectedMatter.memberId}
          records={contributions[selectedMatter.memberId] ?? []}
          save={saveContribution}
        />}
    </>}}
    contextByPlace={{network:operational.length ? <KomaasNetworkInspector entry={explicitEntry}/> : null,matters:operational.length || referenceOpened ? <KomaasNetworkInspector entry={explicitEntry}/> : null}}
    inspectorPlaces={["network","matters"]}
  /></div>;
}

// Presentation-only specimen. No persistence, invitation or authority operation.
function IntroductionSpecimen({close}:{close:()=>void}) {
  const [received,setReceived]=useState(false);
  const fieldStyle={display:"grid",gap:".35rem"};
  const inputStyle={padding:".65rem",border:"1px solid #899783",borderRadius:4,background:"#fff",width:"100%",boxSizing:"border-box" as const};
  if(received) return <section style={{background:"#e4e8dc",padding:"2rem",textAlign:"center",borderRadius:8}}><h3>Your introduction has been received.</h3><p>French-Ward will coordinate the next steps in welcoming this institution into our network.</p><small>Illustrative acknowledgement only · nothing has been submitted or saved.</small><p><button className={composition.secondary} type="button" onClick={close}>Return to your Network →</button></p></section>;
  return <form onSubmit={event=>{event.preventDefault();setReceived(true)}} style={{display:"grid",gap:"1rem",padding:".5rem"}}>
    <p>Introduce an institution and designate its representative for private reception into our network.</p>
    <strong>THE INSTITUTION</strong>
    <label style={fieldStyle}>Institution name<input style={inputStyle} required /></label>
    <label style={fieldStyle}>Country / jurisdiction<input style={inputStyle} required /></label>
    <strong>THE REPRESENTATIVE</strong>
    <label style={fieldStyle}>Full name<input style={inputStyle} required /></label>
    <label style={fieldStyle}>Title or capacity<input style={inputStyle} required /></label>
    <label style={fieldStyle}>Email address<input style={inputStyle} type="email" required /></label>
    <label style={fieldStyle}>Introduction particulars (optional)<textarea style={inputStyle} rows={3}/></label>
    <label><input type="checkbox" required/> I designate this individual as the institution’s proposed representative for reception.</label>
    <label><input type="checkbox" required/> The representative has consented to being contacted regarding participation.</label>
    <p>French-Ward will review your introduction and coordinate the institution’s private reception.</p>
    <small>Local specimen · use fictional particulars only. No information will be saved or sent.</small>
    <button className={composition.primary} type="submit">Submit Introduction →</button>
  </form>;
}
