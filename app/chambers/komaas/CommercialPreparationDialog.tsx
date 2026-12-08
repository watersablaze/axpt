"use client";

import { useState } from "react";
import { RelationshipDialog } from "./RelationshipDialog";
import { CommercialPreparationFields } from "./institutions/CommercialPreparationFields";
import styles from "./institutions/admission-desk.module.css";

export function CommercialPreparationDialog({ name, save, preview = false }: {
  name?: string;
  save?: (data: FormData) => Promise<string>;
  preview?: boolean;
}) {
  const [reference, setReference] = useState("");
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState(false);
  return <RelationshipDialog title={name ? "Prepare commercial introduction" : "New Commercial Introduction"} primary
    onOpen={() => { setReference(""); setError(false); setChecked(false); }}>
    {close => reference ? <section role="status">
      <h3>Preparation recorded</h3>
      <p>French-Ward must review the introduction for admission.</p>
      <a href={"/chambers/komaas/institutions?record=" + encodeURIComponent(reference)}>Inspect preparation</a>
      <button type="button" onClick={close}>Return to Chamber</button>
    </section> : <form className={styles.introductionForm} action={async data => {
      setError(false);
      if (preview) { setChecked(true); return; }
      if (!save) return;
      try { setReference(await save(data)); }
      catch { setError(true); }
    }}>
      <CommercialPreparationFields name={name} />
      {error && <p role="alert">Preparation was not confirmed. Check the register before retrying.</p>}
      {preview && <p>Administrative preview · No introduction will be saved.</p>}
      {checked && <p role="status">Draft reviewed. No introduction was saved.</p>}
      <SavePreparation preview={preview} />
    </form>}
  </RelationshipDialog>;
}

import { useFormStatus } from "react-dom";
function SavePreparation({ preview }: { preview: boolean }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending}>{preview ? "Review draft" : pending ? "Saving…" : "Save for French-Ward review"}</button>;
}
