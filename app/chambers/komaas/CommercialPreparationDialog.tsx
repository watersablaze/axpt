"use client";

import { useState } from "react";
import { RelationshipDialog } from "./RelationshipDialog";
import { CommercialPreparationFields } from "./institutions/CommercialPreparationFields";
import styles from "./institutions/admission-desk.module.css";

export function CommercialPreparationDialog({ name, save }: {
  name?: string;
  save: (data: FormData) => Promise<string>;
}) {
  const [reference, setReference] = useState("");
  const [error, setError] = useState(false);
  return <RelationshipDialog title={name ? "Prepare commercial introduction" : "New commercial institution"} primary
    onOpen={() => { setReference(""); setError(false); }}>
    {close => reference ? <section role="status">
      <h3>Preparation recorded</h3>
      <p>French-Ward must review the introduction for admission.</p>
      <a href={"/chambers/komaas/institutions?record=" + encodeURIComponent(reference)}>Inspect preparation</a>
      <button type="button" onClick={close}>Return to Chamber</button>
    </section> : <form className={styles.introductionForm} action={async data => {
      setError(false);
      try { setReference(await save(data)); }
      catch { setError(true); }
    }}>
      <CommercialPreparationFields name={name} />
      {error && <p role="alert">Preparation was not confirmed. Check the register before retrying.</p>}
      <SavePreparation />
    </form>}
  </RelationshipDialog>;
}

import { useFormStatus } from "react-dom";
function SavePreparation() {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending}>{pending ? "Saving…" : "Save for French-Ward review"}</button>;
}
