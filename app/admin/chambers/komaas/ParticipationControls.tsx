"use client";

import { useRef, useState } from "react";
import { requestPersonalDispatch } from "./personalDispatchFeedback";
import { KOMAAS_INVITATION_VALIDITY_DAYS } from "@/domains/instruments/access/komaasInvitationValidity";
import { useRouter } from "next/navigation";
import styles from "../chambers.module.css";

import { chamberEntrancePath } from "@/domains/instruments/access/komaasInvitationEmail";

export function ParticipationControls({ person, standing, canManage, personalDispatchAvailable = false }: {
  person: "komana" | "jamal";
  standing: string;
  canManage: boolean;
  personalDispatchAvailable?: boolean;
}) {
  const router = useRouter();
  const [prepared, setPrepared] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const dispatchLock = useRef(false);
  const active = standing === "Invited" || standing === "Acknowledged";
  const personalEntrance = person === "komana";
  const renewable = standing === "Expired" || standing === "Revoked";
  const canPrepare = canManage && (renewable || standing === "Eligible to prepare");

  async function record(action: "INVITE" | "REVOKE") {
    if (busy || (action === "INVITE" ? !prepared || !canPrepare : !active || !canManage)) return;
    if (action === "REVOKE" && !window.confirm("Revoke this participant’s Chamber access?")) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/instruments/komaas/foundational-participation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ person, action }),
      });
      if (!response.ok) throw new Error("PARTICIPATION_NOT_CONFIRMED");
      setPrepared(false);
      setMessage(action === "INVITE"
        ? personalEntrance
          ? "Foundational invitation recorded. Personal entrance correspondence has not been dispatched."
          : "Invitation recorded. You can now compose correspondence."
        : "Access revoked.");
      router.refresh();
    } catch {
      setMessage("The change could not be confirmed. Refresh before retrying.");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function dispatchPersonal() {
    if (dispatchLock.current || busy || !personalEntrance || !active ||
        !canManage || !personalDispatchAvailable) return;
    if (!window.confirm("Send a new private entrance link to the recognized participant?")) return;
    dispatchLock.current = true;
    setBusy(true);
    setMessage("");
    try {
      setMessage(await requestPersonalDispatch());
      router.refresh();
    } finally {
      setBusy(false);
      dispatchLock.current = false;
    }
  }

  return <>
    <p className={styles.standing} data-standing={standing}>{standing}</p>
    <p>Displayed standing concerns personal access and participation records.</p>
    {standing === "Acknowledged" && <p>Foundational participation has been acknowledged. Invitation expiration alone does not terminate this recognized standing. Returning authentication remains a separate requirement.</p>}
    {prepared && <section aria-label="Invitation preparation conditions">
      <h4>Invitation preparation</h4>
      <dl className={styles.document}>
        <div><dt>Destination</dt><dd>Komaas Chamber</dd></div>
        <div><dt>Current access standing</dt><dd>{standing}</dd></div>
        <div><dt>Administrative availability</dt><dd>{canManage ? "Available" : "Unavailable"}</dd></div>
        <div><dt>Invitation validity</dt><dd>{KOMAAS_INVITATION_VALIDITY_DAYS} days from recording.</dd></div>
        <div><dt>Authentication requirements</dt><dd>Not confirmed in this interface</dd></div>
        <div><dt>PIN-free entrance</dt><dd>{personalEntrance ? "Private, expiring email link" : "Conventional authentication"}</dd></div>
        <div><dt>Participation continuity</dt><dd>Valid acknowledged participation may continue beyond invitation expiration, subject to the governing agreement and applicable access conditions.</dd></div>
        <div><dt>Returning authentication</dt><dd>{personalEntrance ? "A new private link can renew authentication without repeating a valid acknowledgement." : "Conventional authentication"}</dd></div>
      </dl>
      <p>Prepared for this session. Recording creates the participant’s access invitation. Correspondence dispatch is separate.</p>
    </section>}
    <div className={styles.controls}>
      {canPrepare && !prepared && <button type="button" onClick={() => setPrepared(true)}>
        {renewable ? "Prepare renewal" : "Prepare invitation"}
      </button>}
      {prepared && canPrepare && <>
        <button type="button" disabled={busy} onClick={() => void record("INVITE")}>
          {renewable ? "Record renewal" : "Record invitation"}
        </button>
        <button type="button" disabled={busy} onClick={() => setPrepared(false)}>Cancel preparation</button>
      </>}
      {active && personalEntrance && canManage && (
        <button
          type="button"
          disabled={busy || !personalDispatchAvailable}
          onClick={() => void dispatchPersonal()}
          aria-describedby="personal-entrance-dispatch-status"
        >
          {standing === "Acknowledged"
            ? "Renew personal entrance"
            : "Send personal entrance"}
        </button>
      )}
      {active && personalEntrance && canManage && (
        <p id="personal-entrance-dispatch-status">
          {personalDispatchAvailable
            ? "Dispatch is separate from foundational recording. Provider acceptance is not delivery confirmation."
            : "Personal correspondence is unavailable in the current configuration."}
        </p>
      )}
      {active && personalEntrance && (
        <p role="status">
          Foundational standing is recorded separately from
          personal entrance correspondence. Recording participation
          does not issue an authentication link.
        </p>
      )}
      {active && !personalEntrance && <button type="button" onClick={async () => {
        try {
          await navigator.clipboard.writeText(new URL(chamberEntrancePath, window.location.origin).href);
          setMessage("Entrance link copied.");
        } catch {
          setMessage(new URL(chamberEntrancePath, window.location.origin).href);
        }
      }}>Copy entrance link</button>}
      {active && canManage && <button type="button" disabled={busy} onClick={() => void record("REVOKE")} className={styles.revoke}>Revoke access</button>}
    </div>
    {message && <p role="status">{message}</p>}
  </>;
}
