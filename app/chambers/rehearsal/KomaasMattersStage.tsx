"use client";

import { RoyalIntroductionEditor } from "../komaas/RoyalIntroductionEditor";
import { isRoyalIntroductionSlot, type RoyalIntroductionRecord, type RoyalIntroductionSave } from "@/domains/instruments/access/komaasRoyalIntroductionContract";

import { matterForDisplayEntry, parseNomination, type KomaasLoeMatter, type NominationInput } from "@/domains/institutions/french-ward/commercial/loe/loeApplicationContract";
import { komaasLoePassage } from "@/domains/institutions/french-ward/commercial/loe/komaasLoePassage";
import { useRef, useState, type ReactNode } from "react";
import { useChamberNavigation } from "../../../src/components/chambers/SharedChamberShell";
import { KomaasLoeDialog } from "./KomaasLoeDialog";
import {
  KOMAAS_NETWORK_ENTRIES, type KomaasNetworkEntry,
} from "./KomaasNetworkStage";
import styles from "./komaas-matters.module.css";
import composition from "../komaas/relationship-workspace.module.css";
import { RelationshipDialog } from "../komaas/RelationshipDialog";


export type KomaasPreparation = Readonly<{
  recipient: string;
  recipientEmail?: string;
  recipientPosition?: string;
  capacity: string;
  jurisdiction: string;
  particulars: string;
  notes: string;
}>;

const empty: KomaasPreparation = {
  recipient: "",
  capacity: "",
  jurisdiction: "",
  particulars: "",
  notes: "",
};

type Props = Readonly<{
  entries?: readonly KomaasNetworkEntry[];
  loeMatters?: readonly KomaasLoeMatter[] | null;
  presentationPreview?: boolean;
  royalIntroduction?: RoyalIntroductionRecord;
  saveRoyalIntroduction?: RoyalIntroductionSave;
  onNominate?: (input: NominationInput) => Promise<{reference: string; state: string}>;
  nominator?: string;
  commercialAction?: ReactNode;
  selectedId: string;
  onSelect: (id: string) => void;
  preparations: Record<string, KomaasPreparation>;
  onUpdate: (id: string, value: KomaasPreparation) => void;
}>;

export function KomaasMattersStage({
  entries = KOMAAS_NETWORK_ENTRIES, selectedId, onSelect, preparations, onUpdate, onNominate, loeMatters = null, presentationPreview = false,
  royalIntroduction, saveRoyalIntroduction, nominator, commercialAction,
}: Props) {
  const navigate = useChamberNavigation();
  const entry = entries.find(
    item => item.id === selectedId
  ) ?? entries[0];

  const diamond = entry.kind === "ASSET_GROUP";
  const value = preparations[entry.id] ?? empty;

  const matter = loeMatters ? matterForDisplayEntry(loeMatters, entry.id) : null;
  const canNominate = diamond && matter && komaasLoePassage(matter) === "nominate" && !!onNominate;
  const canEdit = canNominate || (presentationPreview && diamond);
  const [confirmation, setConfirmation] = useState<{reference: string; state: string} | null>(null);
  const [confirmedOpen, setConfirmedOpen] = useState(false);
  const busy = useRef(false);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState("");
  async function requestInvitation() {
    if (presentationPreview) {
      try {
        parseNomination({
          memberId: "preview-only", recipientName: value.recipient,
          recipientEmail: value.recipientEmail ?? "", recipientPosition: value.recipientPosition ?? "",
        });
        setMessage("Draft ready for review in this session. No nomination was sent.");
      } catch {
        setMessage("Enter a representative name, valid email and position before checking the draft.");
      }
      return;
    }
    if (!canNominate || !matter || !onNominate || busy.current || confirmation) return;
    busy.current = true;
    setSending(true); setMessage("");
    try {
      const recorded = await onNominate({memberId:matter.memberId, recipientName:value.recipient,
        recipientEmail:value.recipientEmail ?? "", recipientPosition:value.recipientPosition ?? ""});
      setConfirmedOpen(true);
      setConfirmation(recorded);
    } catch { setMessage("Nomination was not confirmed. Inspect the recorded standing before retrying."); }
    finally { busy.current = false; setSending(false); }
  }
  function update(key: keyof KomaasPreparation, text: string) {
    if (!canEdit || !["recipient","recipientEmail","recipientPosition"].includes(key)) return;
    onUpdate(entry.id, {...value,[key]:text});
    setMessage("");
  }

  function select(id: string) {
    onSelect(id);
    setMessage("");
  }

  const evidence = diamond ? [
    { title: "Institutional identity and representation", items: ["Corporate registration and legal identity", "Authorized representative and capacity", "Supplier or refinery role"] },
    { title: "Asset and custody", items: ["Resource classification and particulars, including diamond parcel particulars where applicable", "Custody evidence and independently verified SKR, if applicable", "Ownership and authority to transact"] },
    { title: "Commercial passage", items: ["Applicable origin, export and compliance documentation"] },
  ] : [
    { title: "Identity and representation", items: ["Individual identity and title", "Represented institution", "Representative capacity"] },
    { title: "Participation and introduction", items: ["Consent to participate", "Approved contact and proposed meeting arrangements"] },
  ];

  return <div className={styles.root}>
    <header className={composition.toolbar}>
      <h2>Relationship matters</h2>
      <div className={composition.actions} role="group" aria-label="Matter group">
        <button type="button" aria-pressed={diamond}
          onClick={() => { const first = entries.find(item => item.kind === "ASSET_GROUP"); if (first) select(first.id); }}>Commercial coordination</button>
        <button type="button" aria-pressed={!diamond} onClick={() => select("royal-01")}>Institutional introductions</button>
      </div>
    </header>

    <div className={styles.layout}>
      <section className={styles.directory} aria-label="Matter subjects">
        <p className={styles.eyebrow}>RELATIONSHIPS</p>
        {entries.filter(
          item => item.kind === entry.kind
        ).map(item => <button type="button"
          key={item.id}
          aria-pressed={item.id === entry.id}
          onClick={() => select(item.id)}>
          <strong>{item.name}</strong>
          <small>{item.territory}</small>
        </button>)}
      </section>

      <section className={styles.workspace}>
        <div className={composition.recordHead}>
        <p className={styles.eyebrow}>
          {diamond ? "COMMERCIAL COORDINATION" : "INSTITUTIONAL COORDINATION"}
        </p>
        <h3>{entry.name}</h3>
        {entry.title && <p>{entry.title}</p>}
        <p>{entry.qualification}</p>
        <p><strong>{entry.actionHeading ?? "Recorded milestone"}</strong> · {entry.coordinationAction}</p>
        </div>

        {diamond && <div className={styles.switcher}><KomaasLoeDialog organization={entry.name} /></div>}
          {diamond ? <section className={composition.recordBlock} aria-label="LOE standing">
            <h4>LOE standing</h4>
            <p>{entry.currentLoeLabel ?? (matter ? "Coordination record available" : "Canonical coordination member unavailable")}</p>
            {commercialAction}
            {!!matter?.receipts?.length && <button type="button" onClick={() => {
              const target = document.getElementById("loe-receipts");
              if (target instanceof HTMLDetailsElement) {
                target.open = true;
                target.scrollIntoView({ block: "nearest" });
                target.querySelector("summary")?.focus();
              }
            }}>Inspect recorded receipts</button>}
            {confirmation && <p role="status">Nomination recorded · {confirmation.reference}</p>}
            {(canEdit && !confirmation || sending || confirmedOpen) && <RelationshipDialog title={presentationPreview ? "Prepare nomination draft" : "Prepare LOE nomination"}>
              {close => confirmation ? <section role="status">
                <h3>Nomination recorded</h3>
                <p>{confirmation.reference} · {confirmation.state.toLowerCase().replaceAll("_", " ")}</p>
                <p>French-Ward, Inc. is responsible for institutional review and invitation authorization.</p>
                <button type="button" onClick={() => { close(); setConfirmedOpen(false); }}>Return to relationship</button>
              </section> : <form key={entry.id} onSubmit={event => {
            event.preventDefault();
            void requestInvitation();
          }}>
            <p>Represented institution · {entry.name}</p>
            <p>Nominator · {presentationPreview ? "Administrator draft preview" : nominator ?? "Authenticated Chamber coordinator"}</p>
            <p>Coordinating institution · Komaas Network</p>
            <p>Receiving review authority · French-Ward, Inc.</p>
            <p>Submitting records the nomination. French-Ward separately authorizes, issues and delivers the invitation.</p>
            <div className={styles.fields}>
              <label>Authorized recipient
                <input required maxLength={120} disabled={!canEdit || sending} value={value.recipient}
                  onChange={event => update("recipient", event.target.value)} />
              </label>
              <label>Recipient email
                <input required maxLength={254} disabled={!canEdit || sending} type="email"
                  value={value.recipientEmail ?? ""} onChange={event => update("recipientEmail", event.target.value)} />
              </label>
              <label>Recipient position / title
                <input required maxLength={180} disabled={!canEdit || sending} value={value.recipientPosition ?? ""}
                  onChange={event => update("recipientPosition", event.target.value)} />
              </label>
            </div>
            <div className={styles.invitationStatus}>
              <div>
                <strong>LOE nomination</strong>
                <small>{presentationPreview ? "Administrator draft preview" : "For French-Ward review"}</small>
              </div>
              <button type="submit" disabled={!canEdit || sending}>
                {presentationPreview ? "Check draft" : sending ? "Recording…" : "Submit nomination to French-Ward"}
              </button>
            </div>
            {matter && <p>Canonical institution · {matter.displayName}</p>}
            {message && <p role="status">{message}</p>}
          </form>}
            </RelationshipDialog>}
          </section> : isRoyalIntroductionSlot(entry.id) && <RoyalIntroductionEditor
            key={entry.id} slot={entry.id} record={royalIntroduction} save={saveRoyalIntroduction} preview={presentationPreview}
            onReturn={navigate ? () => navigate("network") : undefined}
          />}
          <section className={composition.recordBlock} aria-label="Qualification companion">
            <h4>Qualification companion</h4>
            <p>Requirements for the next review. These entries record what to check.</p>
            {evidence.map(group => <details className={composition.qualification} key={group.title}>
              <summary>{group.title} · {group.items.length}</summary>
              <ul>{group.items.map(item => <li key={item}>{item}</li>)}</ul>
            </details>)}
          </section>
      </section>
    </div>
  </div>;
}
