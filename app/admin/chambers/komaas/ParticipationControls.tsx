"use client";

import { useState } from "react";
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
    {prepared && <p>Prepared for this session. Recording creates the participant’s access invitation.</p>}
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
