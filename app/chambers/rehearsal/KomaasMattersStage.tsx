"use client";

import { matterForDisplayEntry, type KomaasLoeMatter, type NominationInput } from "@/domains/institutions/french-ward/commercial/loe/loeApplicationContract";
import { useState } from "react";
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
  onNominate?: (input: NominationInput) => Promise<void>;
  selectedId: string;
  onSelect: (id: string) => void;
  preparations: Record<string, KomaasPreparation>;
  onUpdate: (id: string, value: KomaasPreparation) => void;
}>;

export function KomaasMattersStage({
  selectedId, onSelect, preparations, onUpdate, onNominate, loeMatters = null, presentationPreview = false,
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
    if (!canNominate || !matter || !onNominate || sending) return;
    setSending(true); setMessage("");
    try {
      await onNominate({memberId:matter.memberId, recipientName:value.recipient,
        recipientEmail:value.recipientEmail ?? "", recipientPosition:value.recipientPosition ?? ""});
      // No client-generated receipt or optimistic institutional state.
      setMessage("Refresh the canonical matter status to confirm progression.");
    } catch { setMessage("Invitation was not confirmed. No receipt is available."); }
    finally { setSending(false); }
  }
  function update(key: keyof KomaasPreparation, text: string) {
    if (!canEdit || !["recipient","recipientEmail","recipientPosition"].includes(key)) return;
    onUpdate(entry.id, {...value,[key]:text});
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
          <div className={styles.fields}>
            <label>{diamond ? "Authorized recipient" : "Individual name and title"}
              <input disabled={!canEdit || sending} value={value.recipient}
                onChange={e => update("recipient", e.target.value)} />
            </label>
            {diamond ? <>
              <label>Recipient email
                <input disabled={!canEdit || sending} type="email"
                  value={value.recipientEmail ?? ""}
                  onChange={e => update("recipientEmail", e.target.value)} />
              </label>
              <label>Recipient position / title
                <input disabled={!canEdit || sending}
                  value={value.recipientPosition ?? ""}
                  onChange={e => update("recipientPosition", e.target.value)} />
              </label>
            </> : null}
            <label>{diamond ? "Commercial capacity" : "Represented institution and capacity"}
              <input disabled value={value.capacity}
                onChange={e => update("capacity", e.target.value)} />
            </label>
            <label>Jurisdiction
              <input disabled value={value.jurisdiction}
                onChange={e => update("jurisdiction", e.target.value)} />
            </label>
            <label>{diamond ? "Diamond particulars" : "Introduction particulars"}
              <textarea disabled value={value.particulars}
                onChange={e => update("particulars", e.target.value)} />
            </label>
            <label>Internal preparation notes
              <textarea disabled value={value.notes}
                onChange={e => update("notes", e.target.value)} />
            </label>
          </div>
          {diamond ? <div className={styles.invitationStatus}>
            <div>
              <strong>LOE invitation</strong>
              <small>{presentationPreview ? "Presentation preview · Draft fields only" : matter?.status ?? "Issuance status unavailable · Read-only"}</small>
            </div>
            <button type="button" disabled={!canNominate || sending} onClick={requestInvitation}>
              Request invitation
            </button>
          </div> : null}
          {diamond && matter ? <section aria-label="Qualified matter status"><p>{matter.displayName} · {matter.status}</p></section> : null}
          {message ? <p role="status">{message}</p> : null}
          <h4>Evidence required</h4>
          <ul className={styles.evidence}>
            {evidence.map(item => <li key={item}>{item}</li>)}
          </ul>
          {diamond ? <button type="button"
            onClick={() => setSection("expression")}>
            Preview LOE instrument →
          </button> : null}
        </> : <section className={styles.invitationStatus}>
          <div>
            <strong>French-Ward · Letter of Expression</strong>
            <small>Ethical Commercialization · V1 / 2026</small>
            <small>Live invitation and submission status unavailable</small>
          </div>
          <span>Digital LOE access not activated</span>
        </section>}
        <p className={styles.notice}>
          Read-only coordination context. No live nomination or invitation standing is loaded.
          Invitation requests and submissions are not enabled.
        </p>
      </section>
    </div>
  </div>;
}
