"use client";
import { parseNomination, type KomaasLoeMatter, type NominationInput } from "@/domains/institutions/french-ward/commercial/loe/loeApplicationContract";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CanonicalLoeNomination } from "./CanonicalLoeNomination";
import { SharedChamberShell } from "../../../src/components/chambers/SharedChamberShell";
import { KomaasHomeStage } from "../rehearsal/KomaasHomeStage";
import { KomaasNetworkStage, KomaasNetworkInspector, KOMAAS_NETWORK_ENTRIES } from "../rehearsal/KomaasNetworkStage";
import { KomaasMattersStage, type KomaasPreparation } from "../rehearsal/KomaasMattersStage";
import styles from "../rehearsal/rehearsal.module.css";
export default function KomaasChamberClient({loeMatters=null, nominationPreview=false}: {loeMatters?:readonly KomaasLoeMatter[] | null; nominationPreview?:boolean}) {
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
  const entry = KOMAAS_NETWORK_ENTRIES.find(e => e.id === selectedId) ?? KOMAAS_NETWORK_ENTRIES[0];
  const [selectedMemberId, setSelectedMemberId] = useState("");
  const canonicalMatters = (loeMatters ?? []).filter(
    matter => matter.memberId && matter.displayEntryId === matter.memberId,
  );
  const memberCounts = new Map<string, number>();
  for (const matter of canonicalMatters) {
    memberCounts.set(matter.memberId, (memberCounts.get(matter.memberId) ?? 0) + 1);
  }
  const selectableMatters = canonicalMatters.filter(
    matter => memberCounts.get(matter.memberId) === 1,
  );
  const selectedMatter = selectableMatters.find(
    matter => matter.memberId === selectedMemberId,
  );
  const receipts = selectedMatter?.receipts;

  return <div className={styles.rehearsalRoot}><SharedChamberShell
    identity={{chamberName:"Komaas Network",chamberKind:"Coordinating Chamber",representedInstitution:"Komaas Network",actorCapacityLabel:"Institutional viewing only",postureLabel:"READ ONLY"}}
    places={[{key:"home",label:"Home"},{key:"network",label:"Network"},{key:"matters",label:"Matters"}]}
    stageByPlace={{home:<KomaasHomeStage onSelect={onSelect}/>,network:<KomaasNetworkStage selectedId={selectedId} onSelect={onSelect}/>,matters:<><KomaasMattersStage selectedId={selectedId} onSelect={onSelect} loeMatters={loeMatters} preparations={preparations} onUpdate={(id,value)=>setPreparations(old=>({...old,[id]:value}))} presentationPreview={nominationPreview} onNominate={loeMatters===null || nominationPreview ? undefined : nominate}/>
      {selectableMatters.length > 0 && (
        <label>
          Institution for LOE coordination{" "}
          <select
            value={selectedMatter?.memberId ?? ""}
            onChange={event => setSelectedMemberId(event.target.value)}
          >
            <option value="">Select an institution</option>
            {selectableMatters.map(matter => (
              <option key={matter.memberId} value={matter.memberId}>
                {matter.displayName}
              </option>
            ))}
          </select>
        </label>
      )}
      {selectedMatter?.canNominate && !nominationPreview && <CanonicalLoeNomination
        key={selectedMatter.memberId} memberId={selectedMatter.memberId} nominate={nominate}
      />}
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
