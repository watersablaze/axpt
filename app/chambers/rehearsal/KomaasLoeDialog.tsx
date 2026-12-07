"use client";

import { useRef } from "react";
import { LoePresentationPreview } from "../../french-ward/loe-intake/LoePresentationPreview";
import styles from "./komaas-matters.module.css";

export function KomaasLoeDialog({ organization }: { organization: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  return <>
    <button type="button" ref={trigger} aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
      Preview LOE instrument
    </button>
    <dialog ref={dialog} className={styles.instrumentDialog} aria-label={"LOE instrument for " + organization}
      onClose={() => trigger.current?.focus({ preventScroll: true })}>
      <div className={styles.instrumentBar}>
        <button type="button" autoFocus onClick={() => dialog.current?.close()}>Close instrument</button>
      </div>
      <LoePresentationPreview organization={organization} />
    </dialog>
  </>;
}
