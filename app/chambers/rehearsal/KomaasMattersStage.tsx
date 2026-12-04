"use client";

import { RoyalIntroductionEditor } from "../komaas/RoyalIntroductionEditor";
import { isRoyalIntroductionSlot, type RoyalIntroductionRecord, type RoyalIntroductionSave } from "@/domains/instruments/access/komaasRoyalIntroductionContract";

import { matterForDisplayEntry, parseNomination, type KomaasLoeMatter, type NominationInput } from "@/domains/institutions/french-ward/commercial/loe/loeApplicationContract";
import { useState } from "react";
import { LoePresentationPreview } from "../../french-ward/loe-intake/LoePresentationPreview";
import {
  KOMAAS_NETWORK_ENTRIES,
} from "./KomaasNetworkStage";
import styles from "./komaas-matters.module.css";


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
  loeMatters?: readonly KomaasLoeMatter[] | null;
  presentationPreview?: boolean;
  royalIntroduction?: RoyalIntroductionRecord;
  saveRoyalIntroduction?: RoyalIntroductionSave;
  onNominate?: (input: NominationInput) => Promise<void>;
  selectedId: string;
  onSelect: (id: string) => void;
  preparations: Record<string, KomaasPreparation>;
  onUpdate: (id: string, value: KomaasPreparation) => void;
}>;

export function KomaasMattersStage({
  selectedId, onSelect, preparations, onUpdate, onNominate, loeMatters = null, presentationPreview = false,
  royalIntroduction, saveRoyalIntroduction,
}: Props) {
  const entry = KOMAAS_NETWORK_ENTRIES.find(
    item => item.id === selectedId
  ) ?? KOMAAS_NETWORK_ENTRIES[0];

  const diamond = entry.kind === "ASSET_GROUP";
  const value = preparations[entry.id] ?? empty;
  const [section, setSection] =
    useState<"preparation" | "expression">("preparation");

  const matter = loeMatters ? matterForDisplayEntry(loeMatters, entry.id) : null;
  const canNominate = diamond && matter?.canNominate === true && !!onNominate;
  const canEdit = canNominate || (presentationPreview && diamond);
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
    if (!canNominate || !matter || !onNominate || sending) return;
    setSending(true); setMessage("");
    try {
      await onNominate({memberId:matter.memberId, recipientName:value.recipient,
        recipientEmail:value.recipientEmail ?? "", recipientPosition:value.recipientPosition ?? ""});
      setMessage("Nomination recorded for French-Ward review.");
    } catch { setMessage("Invitation was not confirmed. No receipt is available."); }
    finally { setSending(false); }
  }
  function update(key: keyof KomaasPreparation, text: string) {
    if (!canEdit || !["recipient","recipientEmail","recipientPosition"].includes(key)) return;
    onUpdate(entry.id, {...value,[key]:text});
    setMessage("");
  }

  function select(id: string) {
    onSelect(id);
    setSection("preparation");
    setMessage("");
  }

  const evidence = diamond ? [
    "Corporate registration and legal identity",
    "Authorized representative and capacity",
    "Supplier or refinery role",
    "Diamond classification and parcel particulars",
    "Custody evidence and independently verified SKR, if applicable",
    "Ownership and authority to transact",
    "Applicable origin, export and compliance documentation",
  ] : [
    "Individual identity and title",
    "Represented institution",
    "Representative capacity",
    "Consent to participate",
    "Approved contact and proposed meeting arrangements",
  ];

  return <div className={styles.root}>
    <section className={styles.hero}>
      <p className={styles.eyebrow}>KOMAAS · COORDINATED MATTERS</p>
      <h2>Coordinated matters</h2>
      <p>Commercial and institutional coordination.</p>
      <div className={styles.switcher}>
        <button type="button" aria-pressed={diamond}
          onClick={() => select("asset-01")}>
          Diamond coordination · 05
        </button>
        <button type="button" aria-pressed={!diamond}
          onClick={() => select("royal-01")}>
          Royal introductions · 05
        </button>
      </div>
    </section>

    <div className={styles.layout}>
      <section className={styles.directory} aria-label="Matter subjects">
        <p className={styles.eyebrow}>RELATIONSHIPS</p>
        {KOMAAS_NETWORK_ENTRIES.filter(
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
        <p className={styles.eyebrow}>
          {diamond ? "COMMERCIAL COORDINATION" : "INSTITUTIONAL COORDINATION"}
        </p>
        <h3>{entry.name}</h3>
        <p>{entry.qualification}</p>
        <p className={styles.boundary}>{entry.coordinationAction}</p>

        <div className={styles.switcher}>
          <button type="button"
            aria-pressed={section === "preparation"}
            onClick={() => setSection("preparation")}>
            {diamond ? "Invitation preparation" : "Preparation"}
          </button>
          {diamond ? <button type="button"
            aria-pressed={section === "expression"}
            onClick={() => setSection("expression")}>
            LOE preview
          </button> : null}
        </div>

        {section === "preparation" || !diamond ? <>
          {diamond ? <form key={entry.id} onSubmit={event => {
            event.preventDefault();
            void requestInvitation();
          }}>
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
                <small>{presentationPreview ? "Administrator draft preview" : matter?.status ?? "Canonical coordination member unavailable"}</small>
              </div>
              <button type="submit" disabled={!canEdit || sending}>
                {presentationPreview ? "Check draft" : sending ? "Recording…" : "Record nomination"}
              </button>
            </div>
            {matter && <p>Canonical institution · {matter.displayName}</p>}
            {message && <p role="status">{message}</p>}
          </form> : isRoyalIntroductionSlot(entry.id) && <RoyalIntroductionEditor
            key={entry.id} slot={entry.id} record={royalIntroduction} save={saveRoyalIntroduction} preview={presentationPreview}
          />}
          <h4>Evidence required</h4>
          <ul className={styles.evidence}>
            {evidence.map(item => <li key={item}>{item}</li>)}
          </ul>
          {diamond ? <button type="button"
            onClick={() => setSection("expression")}>
            Preview LOE instrument →
          </button> : null}
        </> : <section aria-label="Letter of Expression preview">
          <LoePresentationPreview key={entry.id} organization={entry.name} />
        </section>}
      </section>
    </div>
  </div>;
}
