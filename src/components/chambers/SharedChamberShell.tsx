"use client";

import Image from "next/image";

import { createContext, useContext, useId, useRef, useState, type ReactNode } from "react";
import styles from "./SharedChamberShell.module.css";

/** Presentational-only contract: ALL input must be server-authorized in real consumers. */
export type ChamberPlace = Readonly<{
  key: string;
  label: string;
  description?: string;
  /** Supplied by the authorized consumer; not a permission or live count. */
  marker?: string;
}>;

export type ChamberShellIdentity = Readonly<{
  chamberName: string;
  chamberKind: string;
  /** Separate displayed institution; no authority implied by a name. */
  representedInstitution: string;
  /** Must be independently verified by server for non-rehearsal consumers. */
  actorCapacityLabel: string;
  postureLabel: string;
  /** Authenticated display identity; never confers authority. */
  authenticatedAccountName?: string;
}>;

export type ChamberShellProps = Readonly<{
  identity: ChamberShellIdentity;
  places: readonly ChamberPlace[];
  stageByPlace: Readonly<Record<string, ReactNode>>;
  contextByPlace: Readonly<Record<string, ReactNode>>;
  /** Place keys for which a task-specific inspector is offered; omitted = no inspector. */
  inspectorPlaces?: readonly string[];
  /** Optional descriptive location after Chamber and Place; never inferred from network. */
  matterLabel?: string;
  /** Visual context only. Never authorizes an operation. */
  visualEnvironment?: "institutional" | "operations";
  rehearsalNotice?: string;
  directoryCompanion?: (navigate: (key: string) => void) => ReactNode;
}>;

const ChamberNavigationContext =
  createContext<((key: string) => void) | null>(null);

export function useChamberNavigation() {
  return useContext(ChamberNavigationContext);
}

export function SharedChamberShell({
  identity, places, stageByPlace, contextByPlace, inspectorPlaces = [], matterLabel,
  visualEnvironment = "institutional", rehearsalNotice, directoryCompanion,
}: ChamberShellProps) {
  const [selectedKey, setSelectedKey] = useState(places[0]?.key ?? "");
  const [contextOpen, setContextOpen] = useState(false);
  const stageRef = useRef<HTMLElement>(null);
  const stageId = useId();
  // A configuration change must not display a section from the prior Chamber.
  const activeKey = places.some((place) => place.key === selectedKey)
    ? selectedKey
    : (places[0]?.key ?? "");
  const active = places.find((place) => place.key === activeKey);
  const inspectorAvailable = inspectorPlaces.includes(activeKey) && contextByPlace[activeKey] != null;
  const inspectorVisible = inspectorAvailable && contextOpen;

  function selectPlace(key: string) {
    if (!places.some((place) => place.key === key)) return;
    setSelectedKey(key);
    setContextOpen(false);
    stageRef.current?.scrollTo({ top: 0, behavior: "auto" });
    stageRef.current?.focus({ preventScroll: true });
  }

  return (
    <div className={styles.page} data-chamber-shell data-environment={visualEnvironment}>
      <header className={styles.masthead}>
        <div className={styles.mastheadCrown}>
          <div className={styles.brandBlock}>
            <Image className={styles.sigil} src="/sigil/v4/axpt_sigil_V4_globe.png" alt="" width={42} height={42} />
            <span className={styles.brand}>AXPT <span>Chambers</span></span>
          </div>
          {identity.authenticatedAccountName && (
            <div className={styles.accountAnchor}
              aria-label="Authenticated account">
              <span className={styles.identityCaption}>
                Authenticated account
              </span>
              <strong>{identity.authenticatedAccountName}</strong>
              <span className={styles.capacity}>
                Chamber participant
              </span>
            </div>
          )}
          <div className={styles.identityAnchor} aria-label="Represented institutional context">
            <div className={styles.identityText}>
              <span className={styles.identityCaption}>Represented institution</span>
              <strong>{identity.representedInstitution}</strong>
              <span className={styles.capacity}>{identity.actorCapacityLabel}</span>
            </div>
          </div>
        </div>
        <div className={styles.locationBand}>
          <span className={styles.locationCaption}>You are here</span>
          <nav className={styles.breadcrumbs} aria-label="Chamber navigation path">
            <span>AXPT</span><span className={styles.pathSeparator} aria-hidden="true">›</span>
            <span>Chambers</span><span className={styles.pathSeparator} aria-hidden="true">›</span>
            <span className={styles.chamberCrumb}>{identity.chamberName}</span><span className={styles.pathSeparator} aria-hidden="true">›</span>
            <strong aria-current={matterLabel ? undefined : "page"}>{active?.label ?? "No section"}</strong>
            {matterLabel ? <><span className={styles.pathSeparator} aria-hidden="true">›</span><strong aria-current="page">{matterLabel}</strong></> : null}
          </nav>
          <span className={styles.locationPosture}>{identity.postureLabel}</span>
        </div>
      </header>

      <div data-chamber-grid className={`${styles.shell} ${!inspectorVisible ? styles.shellContextClosed : ""}`}>
        <aside data-chamber-directory className={styles.directory} aria-label="Chamber directory">
          <div className={styles.directoryHeader}>
            <span className={styles.eyebrow}>{identity.chamberKind}</span>
            <h1>{identity.chamberName}</h1>
          </div>
          <nav className={styles.directoryLinks} aria-label="Chamber sections">
            {places.map((place) => (
              <button
                key={place.key} type="button" onClick={() => selectPlace(place.key)}
                aria-current={activeKey === place.key ? "page" : undefined}
                aria-controls={stageId}
                className={activeKey === place.key ? styles.active : ""}
                title={place.description}
              >
                <span>{place.label}</span>
                {place.marker && <small>{place.marker}</small>}
              </button>
            ))}
          </nav>
          {directoryCompanion?.(selectPlace)}
          <div className={styles.directoryFooter}>
            <span className={styles.eyebrow}>Institutional boundary</span>
            <p>Relationships do not confer access or governing authority.</p>
          </div>
        </aside>

        <div data-chamber-stage-column className={styles.stageColumn}>
          <div className={styles.stageTopline}>
            <span className={styles.eyebrow}>{active?.label ?? "Chamber"}</span>
            <div className={styles.stageTools}>
              {inspectorAvailable ? (
                <button type="button" className={styles.inspectorButton}
                  aria-controls={`${stageId}-context`} aria-expanded={inspectorVisible}
                  onClick={() => setContextOpen((value) => !value)}>
                  <span aria-hidden="true">{inspectorVisible ? "×" : "ⓘ"}</span>
                  {inspectorVisible ? "Close details" : "Inspect details"}
                </button>
              ) : null}
            </div>
          </div>
          <main data-chamber-stage id={stageId} className={styles.stage} ref={stageRef} tabIndex={-1} aria-label={`${active?.label ?? "Chamber"} working stage`}>
            <ChamberNavigationContext.Provider value={selectPlace}>
              {stageByPlace[activeKey] ?? <div className={styles.empty}>No content is configured for this section.</div>}
            </ChamberNavigationContext.Provider>
          </main>
        </div>

        <aside data-chamber-inspector id={`${stageId}-context`} className={styles.context} aria-label="Supporting details for the current place" hidden={!inspectorVisible}>
          <span className={styles.eyebrow}>Context inspector</span>
          <h2>{active?.label ?? "Chamber"}</h2>
          {contextByPlace[activeKey] ?? <p>No contextual record is configured.</p>}
          {rehearsalNotice ? <p className={styles.rehearsalNotice}>{rehearsalNotice}</p> : null}
        </aside>
      </div>
    </div>
  );
}
