"use client";

import { useRef, useState } from "react";
import styles from "./admin.module.css";

export default function CopyInvitation({ url }: { url: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Invitation link copied.");
    } catch {
      input.current?.focus();
      input.current?.select();
      setMessage("Link selected. Copy it using your device’s copy command.");
    }
  }

  return (
    <>
      <div className={styles.copy}>
        <input ref={input} aria-label="Invitation link" readOnly value={url} />
        <button type="button" onClick={copy}>Copy link</button>
      </div>
      {message && <p role="status">{message}</p>}
    </>
  );
}
