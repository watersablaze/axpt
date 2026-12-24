"use client";

import { useState } from "react";
import { KOMAAS_INVITATION_VALIDITY_DAYS } from "@/domains/instruments/access/komaasInvitationValidity";
import { useRouter } from "next/navigation";
import styles from "../chambers.module.css";

import { chamberEntrancePath } from "@/domains/instruments/access/komaasInvitationEmail";

export function ParticipationControls({ person, standing, canManage }: {
  person: "komana" | "jamal";
  standing: string;
  canManage: boolean;
}) {
  const router = useRouter();
  const [prepared, setPrepared] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const active = standing === "Invited" || standing === "Acknowledged";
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
      setMessage(action === "INVITE" ? "Invitation recorded. You can now compose correspondence." : "Access revoked.");
      router.refresh();
    } catch {
      setMessage("The change could not be confirmed. Refresh before retrying.");
      router.refresh();
    } finally {
      setBusy(false);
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
        <div><dt>PIN-free entrance</dt><dd>Integrated qualification pending</dd></div>
        <div><dt>Participation continuity</dt><dd>Valid acknowledged participation may continue beyond invitation expiration, subject to the governing agreement and applicable access conditions.</dd></div>
        <div><dt>Returning authentication</dt><dd>Integrated qualification pending</dd></div>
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
      {active && <button type="button" onClick={async () => {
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
