"use client";
import { matterForDisplayEntry, parseNomination, type KomaasLoeMatter, type NominationInput } from "@/domains/institutions/french-ward/commercial/loe/loeApplicationContract";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { RoyalIntroductionEditor } from "./RoyalIntroductionEditor";
import type { RoyalIntroductionSave, RoyalIntroductionRecord } from "@/domains/instruments/access/komaasRoyalIntroductionContract";
import { SharedChamberShell } from "../../../src/components/chambers/SharedChamberShell";
import { KomaasHomeStage } from "../rehearsal/KomaasHomeStage";
import { KomaasNetworkStage, KomaasNetworkInspector, KOMAAS_NETWORK_ENTRIES, type KomaasNetworkEntry } from "../rehearsal/KomaasNetworkStage";
import { KomaasMattersStage, type KomaasPreparation } from "../rehearsal/KomaasMattersStage";
import styles from "../rehearsal/rehearsal.module.css";
export default function KomaasChamberClient({ loeMatters = null, nominationPreview = false, royalIntroductions = {}, saveRoyalIntroduction }: {
  loeMatters?: readonly KomaasLoeMatter[] | null;
  nominationPreview?: boolean;
  royalIntroductions?: Record<string, RoyalIntroductionRecord>;
  saveRoyalIntroduction?: RoyalIntroductionSave;
}) {
  const router = useRouter();
  const [preparations, setPreparations] = useState<Record<string,KomaasPreparation>>({});
  async function nominate(input:NominationInput) {
    const response = await fetch("/api/chambers/komaas/loe/nominate", {
      method:"POST", credentials:"same-origin", headers:{"Content-Type":"application/json"},
      body:JSON.stringify(parseNomination(input)), cache:"no-store"
    });
    if (!response.ok) throw new Error("LOE_NOMINATION_NOT_CONFIRMED");
    router.refresh();
  }
  const [selectedId, onSelect] = useState(KOMAAS_NETWORK_ENTRIES[0].id);
  const [introductions, setIntroductions] = useState(royalIntroductions);
  const [creating, setCreating] = useState(false);
  const entries: KomaasNetworkEntry[] = [
    ...KOMAAS_NETWORK_ENTRIES.map(item => introductions[item.id] ? {
      ...item, name: introductions[item.id].details.name,
      territory: introductions[item.id].details.jurisdiction || item.territory,
    } : item),
    ...(loeMatters ?? []).filter(matter => matter.displayEntryId.startsWith("member:")).map(matter => ({
      id: matter.displayEntryId, kind: "ASSET_GROUP" as const, name: matter.displayName,
      territory: "", sourcePosture: "Institutional coordination register", qualification: "Admitted coordination member",
      coordinationAction: "Coordinate LOE nomination under the applicable authority", proposedCarats: null,
      product: null, loeStatus: "NOT_ISSUED" as const, evidence: "Canonical coordination member record",
    })),
    ...Object.values(introductions).filter(record => !KOMAAS_NETWORK_ENTRIES.some(item => item.id === record.slot)).map(record => ({
      id: record.slot, kind: "ROYAL_INTRODUCTION" as const, name: record.details.name,
      territory: record.details.jurisdiction, sourcePosture: "Introduction preparation register",
      qualification: record.details.standing === "CLOSED" ? "Closed" : "Preparation record",
      coordinationAction: "Open the saved introduction", proposedCarats: null,
      product: null, loeStatus: "NOT_APPLICABLE" as const, evidence: "Recorded introduction preparation",
    })),
  ];
  const entry = entries.find(item => item.id === selectedId) ?? entries[0];
  const saveIntroduction: RoyalIntroductionSave | undefined = saveRoyalIntroduction && !nominationPreview ? async input => {
    const saved = await saveRoyalIntroduction(input);
    setIntroductions(records => ({ ...records, [saved.slot]: saved }));
    return saved;
  } : undefined;
  const selectedMatter = matterForDisplayEntry(loeMatters ?? [], entry.id);
  const receipts = selectedMatter?.receipts;

  return <div className={styles.rehearsalRoot}><SharedChamberShell
    identity={{chamberName:"Komaas Network",chamberKind:"Coordinating Chamber",representedInstitution:"Komaas Network",actorCapacityLabel:nominationPreview ? "Administrator draft preview" : "Institutional coordination",postureLabel:nominationPreview ? "PREVIEW" : loeMatters?.some(matter => matter.canNominate) || saveRoyalIntroduction ? "COORDINATION" : "READ ONLY"}}
    places={[{key:"home",label:"Home"},{key:"network",label:"Network"},{key:"matters",label:"Matters"}]}
    stageByPlace={{home:<KomaasHomeStage onSelect={onSelect}/>,network:<KomaasNetworkStage entries={entries} selectedId={selectedId} onSelect={onSelect}/>,matters:<>
      {saveIntroduction && <a href="/chambers/komaas/institutions">Prepare commercial institution introductions</a>}
      {(saveIntroduction || nominationPreview) && <section aria-label="Additional Royal Introductions">
        <button type="button" onClick={() => setCreating(value => !value)}>{creating ? "Close new preparation" : "New Royal Introduction"}</button>
        {creating && <RoyalIntroductionEditor slot={null} save={saveIntroduction} preview={nominationPreview} />}
      </section>}
      <KomaasMattersStage entries={entries} key={entry.id} selectedId={entry.id} onSelect={onSelect}
        loeMatters={loeMatters} preparations={preparations}
        onUpdate={(id,value)=>setPreparations(old=>({...old,[id]:value}))}
        presentationPreview={nominationPreview} onNominate={loeMatters===null || nominationPreview ? undefined : nominate}
        royalIntroduction={introductions[entry.id]} saveRoyalIntroduction={saveIntroduction}/>
      {selectedMatter && receipts?.length === 0 && (
        <p>No LOE receipts recorded for this institution.</p>
      )}
      {receipts && receipts.length > 0 && (
        <section aria-label="LOE receipts">
          <h2>LOE receipts</h2>
          {receipts.map(receipt => (
            <dl key={receipt.nomination.reference}>
              <dt>Nomination recorded</dt>
              <dd>
                {receipt.nomination.reference} ·{" "}
                <time dateTime={receipt.nomination.occurredAt}>
                  {receipt.nomination.occurredAt.slice(0, 10)}
                </time>
              </dd>
              <dt>Invitation</dt>
              <dd>{receipt.invitation ? (
                <>{receipt.invitationStatus === "REVOKED" ? "Revoked" : receipt.invitationStatus === "EXPIRED" ? "Expired" : "Issued"} · {receipt.invitation.reference} ·{" "}
                  <time dateTime={receipt.invitation.occurredAt}>
                    {receipt.invitation.occurredAt.slice(0, 10)}
                  </time>
                </>
              ) : "Awaiting issuance"}</dd>
              <dt>Submission</dt>
              <dd>{receipt.submission ? (
                <>Received · {receipt.submission.reference} ·{" "}
                  <time dateTime={receipt.submission.occurredAt}>
                    {receipt.submission.occurredAt.slice(0, 10)}
                  </time>
                </>
              ) : receipt.invitationStatus ? "Closed" : "Awaiting receipt"}</dd>
            </dl>
          ))}
        </section>
      )}
    </>}}
    contextByPlace={{network:<KomaasNetworkInspector entry={entry}/>,matters:<KomaasNetworkInspector entry={entry}/>}}
    inspectorPlaces={["network","matters"]}
  /></div>;
}
