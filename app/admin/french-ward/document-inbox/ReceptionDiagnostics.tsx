import "server-only";
import { getDocumentDropPrisma } from "@/infrastructure/db/documentDropPrisma";
import { readReceptionDiagnostics } from "@/domains/institutions/french-ward/document-drop/diagnostics";
import type { IntakeActor } from "@/domains/institutions/french-ward/document-drop/intake-context";
import type { ReceptionScope } from "@/domains/institutions/french-ward/document-drop/contract";
import styles from "./inbox.module.css";

export async function ReceptionDiagnostics({actor,scope}:{actor:IntakeActor;scope:ReceptionScope}){
  const rows=await getDocumentDropPrisma().$transaction(tx=>readReceptionDiagnostics(tx,actor,scope)).catch(()=>null);
  return <details className={styles.file}>
    <summary>Restricted reception diagnostics</summary>
    <p>Latest 25 observations for this reception scope. Identical classifications and operations are coalesced within five-minute intervals.</p>
    {rows===null?<p>Diagnostic state unavailable.</p>:rows.length===0?<p>No diagnostic observations recorded.</p>:
      <ul>{rows.map((row,index)=><li key={index}><strong>{row.classification}</strong> · {row.operation} · <time dateTime={row.occurredAt.toISOString()}>{row.occurredAt.toISOString()}</time></li>)}</ul>}
  </details>;
}
