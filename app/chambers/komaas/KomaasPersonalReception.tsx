"use client";

import { useState } from "react";

import { SharedChamberShell } from "../../../src/components/chambers/SharedChamberShell";
import { KomaasHomeStage } from "../rehearsal/KomaasHomeStage";
import { KomaasNetworkStage } from "../rehearsal/KomaasNetworkStage";
import composition from "./relationship-workspace.module.css";
import styles from "../rehearsal/rehearsal.module.css";
import personal from "./personal-reception.module.css";

// Only the server-authorized personal branch supplies this presentation.
// Never use rehearsal entries or operative institutional callbacks here.
export function KomaasPersonalReception({
  participantName,
}: {
  participantName: string;
}) {
  const [signingOut, setSigningOut] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);
  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    setSignOutFailed(false);
    try {
      const response = await fetch("/api/auth/clear-session", {
        method: "POST", credentials: "same-origin", mode: "same-origin",
        cache: "no-store", redirect: "error",
      });
      const result = await response.json();
      if (!response.ok || result?.success !== true) throw new Error("SIGN_OUT_INCOMPLETE");
      window.location.replace("/login?next=%2Fchambers%2Fkomaas");
    } catch {
      setSignOutFailed(true);
      setSigningOut(false);
    }
  }
  return <div className={`${styles.rehearsalRoot} ${personal.personalChamber}`}>
    <SharedChamberShell
      identity={{
        authenticatedAccountName: participantName,
        chamberName: "Komaas Network",
        chamberKind: "Coordinating Chamber",
        representedInstitution: "Komaas Network",
        actorCapacityLabel: "Personal foundational participation",
        postureLabel: "READ ONLY",
      }}
      places={[
        { key: "home", label: "Home" },
        { key: "network", label: "Network" },
        { key: "matters", label: "Matters" },
      ]}
      directoryCompanion={navigate => (
        <section className={`${composition.announcement} ${personal.mobileVoice}`} aria-label="Chamber Voice">
          <h2><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M3 9h5l10-5v16L8 15H3zM7 15l2 6h3l-2-6M21 8v8"/></svg> Chamber Voice</h2>
          <p className={composition.guidanceLabel}>GUIDANCE FOR YOU</p>
          <a className={composition.secondary}
            href="/chambers/komaas?consortiumOrientation=0">
            Consortium Network Orientation
          </a>
          <p>Explore our institutional framework and continuing relationships.</p>
          <button type="button" className={composition.secondary}
            onClick={() => { navigate("home"); requestAnimationFrame(() => document.getElementById("institutional-passage")?.scrollIntoView({ block: "start" })); }}>
            Review network guidance
          </button>
          <p>Explore how introductions develop into continuing relationships.</p>
          <a className={composition.secondary} href="/chambers/komaas/personal/manifesto">Read the Eco-Nommo Manifesto →</a>
          <div className={`${composition.foundationRail} ${personal.mobileFoundation}`}>
            <p className={composition.guidanceLabel}>OUR FOUNDATION</p>
            <strong>Foundational Partnership Agreement</strong>
            <p>The governing foundation of our partnership.</p>
            <p>KG-FWI-PA-2026-001</p>
            <a className={composition.secondary} href="/chambers/komaas/personal/agreement" target="_blank" rel="noopener noreferrer">Read the executed Partnership Agreement (PDF)</a>
          </div>
          <button type="button" className={composition.secondary}
            onClick={signOut} disabled={signingOut || signOutFailed}>
            {signingOut ? "Signing out…" : "Sign out"}
          </button>
          {signOutFailed && <p role="alert">Sign-out could not be confirmed. Close this window and contact AXPT before continuing.</p>}
        </section>
      )}
      stageByPlace={{
        home: <KomaasHomeStage participantName={participantName} personalReception entries={[]} awareness={[]} admittedCount={0} onSelect={() => {}} />,
        network: <KomaasNetworkStage personalReception entries={[]} referenceEntries={[]} selectedId="" onSelect={() => {}} />,
        matters: <section className={composition.voice}>
          <h2>Institutional Matters</h2>
          <p>No institutional correspondence or commercial matters are projected into this personal reception.</p>
          <p>Continuing foundational participation remains distinct from separately authorized institutional coordination.</p>
        </section>,
      }}
      contextByPlace={{}}
    />
  </div>;
}
