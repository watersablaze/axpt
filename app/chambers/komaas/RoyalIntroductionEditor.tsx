"use client";

import { useState } from "react";
import {
  INTRODUCTION_CONSENTS, INTRODUCTION_STANDINGS, parseRoyalIntroduction, ROYAL_FIELDS,
  type RoyalIntroductionRecord, type RoyalIntroductionSave, type RoyalIntroductionSlot,
} from "@/domains/instruments/access/komaasRoyalIntroductionContract";
import styles from "../rehearsal/komaas-matters.module.css";

const empty = {
  name: "", title: "", institution: "", capacity: "", jurisdiction: "", particulars: "", notes: "",
  consent: "PENDING" as const, standing: "PREPARATION" as const,
};

export function RoyalIntroductionEditor({ slot, record, save, preview }: {
  slot: RoyalIntroductionSlot | null;
  record?: RoyalIntroductionRecord;
  save?: RoyalIntroductionSave;
  preview: boolean;
}) {
  const [values, setValues] = useState(record?.details ?? empty);
  const [recordSlot, setRecordSlot] = useState(slot);
  const [revision, setRevision] = useState(record?.revision ?? null);
  const [updatedAt, setUpdatedAt] = useState(record?.updatedAt);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const closed = record?.details.standing === "CLOSED";
  const [savedClosed, setSavedClosed] = useState(closed);
  const canEdit = preview || Boolean(save);

  if (!canEdit) return <p>Introduction preparation is available to the recognized Komaas coordinator.</p>;
  return <form className={styles.introductionForm} onSubmit={async event => {
    event.preventDefault();
    if (pending || savedClosed) return;
    let details;
    try {
      details = parseRoyalIntroduction(values);
    } catch {
      setMessage("Enter an individual name. Ready or introduced records also require recorded consent, institution and capacity.");
      return;
    }
    if (preview) {
      setMessage("Draft checked in this preview. No introduction was saved.");
      return;
    }
    if (!save) return;
    setPending(true);
    setMessage("");
    try {
      const result = await save({ slot: recordSlot, revision, details });
      setRecordSlot(result.slot);
      setSavedClosed(result.details.standing === "CLOSED");
      setRevision(result.revision);
      setUpdatedAt(result.updatedAt);
      setValues(result.details);
      setMessage("Introduction saved.");
    } catch {
      setMessage("The save could not be confirmed. Reload to check the latest saved revision before retrying.");
    } finally {
      setPending(false);
    }
  }}>
    <p>Record the relationship and its preparation status. Institutional admission and authority follow their own approvals.</p>
    <fieldset className={styles.fields} disabled={pending || savedClosed}>
      {ROYAL_FIELDS.map(([key, label, maximum]) => <label key={key}>{label}
        {key === "particulars" || key === "notes"
          ? <textarea maxLength={maximum} value={values[key]} onChange={event => setValues({ ...values, [key]: event.target.value })} />
          : <input required={key === "name"} maxLength={maximum} value={values[key]} onChange={event => setValues({ ...values, [key]: event.target.value })} />}
      </label>)}
      <label>Consent standing
        <select value={values.consent} onChange={event => {
          const consent = INTRODUCTION_CONSENTS.find(value => value === event.target.value);
          if (consent) setValues({ ...values, consent });
        }}>
          {INTRODUCTION_CONSENTS.map(value => <option key={value} value={value}>{value.toLowerCase()}</option>)}
        </select>
      </label>
      <label>Introduction standing
        <select value={values.standing} onChange={event => {
          const standing = INTRODUCTION_STANDINGS.find(value => value === event.target.value);
          if (standing) setValues({ ...values, standing });
        }}>
          {INTRODUCTION_STANDINGS.map(value => <option key={value} value={value}>{value.toLowerCase()}</option>)}
        </select>
      </label>
    </fieldset>
    <button type="submit" disabled={pending || savedClosed}>{preview ? "Check draft" : pending ? "Saving…" : "Save preparation"}</button>
    {savedClosed && <p>This preparation is closed.</p>}
    {updatedAt && <p>Saved revision · <time dateTime={updatedAt}>{updatedAt.slice(0, 10)}</time></p>}
    {message && <p role="status">{message}</p>}
  </form>;
}
