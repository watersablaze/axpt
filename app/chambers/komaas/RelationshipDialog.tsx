"use client";

import { useRef, useState, type ReactNode } from "react";
import styles from "./relationship-workspace.module.css";

export function RelationshipDialog({ title, children, primary = false, onOpen }: {
  title: string;
  children: (close: () => void) => ReactNode;
  primary?: boolean;
  onOpen?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [opened, setOpened] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = () => dialog.current?.close();
  return <>
    <button ref={trigger} type="button" className={primary ? styles.primary : styles.secondary}
      onClick={() => { onOpen?.(); dialog.current?.showModal(); setOpened(true); }}>{title}</button>
    <dialog ref={dialog} className={styles.dialog} aria-label={title} onClose={() => { setOpened(false); trigger.current?.focus(); }}>
      <div className={styles.dialogHead}>
        <h2>{title}</h2>
        <button type="button" className={styles.secondary} onClick={close}>Close</button>
      </div>
      {opened && children(close)}
    </dialog>
  </>;
}
