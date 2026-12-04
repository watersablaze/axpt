"use client";

import { useState } from "react";
import styles from "./opening.module.css";

const address = "connect@axpt.io";

export function ChambersContact() {
  const [message, setMessage] = useState("");
  return <section className={styles.contact} aria-label="Connect with AXPT">
    <h3>Connect with AXPT</h3>
    <div><span className={styles.address}>{address}</span>
      <button type="button" onClick={async () => {
        try {
          await navigator.clipboard.writeText(address);
          setMessage("Email address copied.");
        } catch {
          setMessage("Select the email address to copy it.");
        }
      }}>Copy email</button>
    </div>
    <p role="status">{message}</p>
  </section>;
}
