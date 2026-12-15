import Link from "next/link";
import { redirect } from "next/navigation";
import { field, requireAtelierOperator } from "../../../admin/instruments/atelier/operator";
import { atelierPrisma } from "@/domains/instruments/atelier/db";
import { changeDocumentaryPlacement } from "@/domains/institutions/french-ward/profileEdition04/documentaryCommands";
import {
  documentaryCatalog, documentaryContexts, projectDocumentaryCollection,
  readAssociations, resolveDocumentaryBinding,
} from "@/domains/institutions/french-ward/profileEdition04/documentaryCollection";

import styles from "./documents.module.css";

const path = "/french-ward/institutional-admin/documents";

async function place(action: "ADD" | "REMOVE" | "RESTORE" | "REORDER", form: FormData) {
  "use server";
  const actor = await requireAtelierOperator();
  try {
    await changeDocumentaryPlacement(actor, {
      action, reference: field(form, "reference"), context: field(form, "context"),
      revision: Number(field(form, "revision")), position: Number(field(form, "position")),
      digest: field(form, "digest"), versionId: field(form, "versionId"),
    });
  } catch {
    redirect(path + "?result=conflict");
  }
  redirect(path + "?result=saved");
}

export const dynamic = "force-dynamic";

export default async function ProfileDocumentsPage({ searchParams }: {
  searchParams: Promise<{ result?: string; recipient?: string }>;
}) {
  await requireAtelierOperator();
  const { result, recipient } = await searchParams;
  const email = typeof recipient === "string" && recipient.length <= 254 ? recipient.trim() : "";
  const viewer = email ? await atelierPrisma.user.findUnique({ where: { email }, select: { id: true, email: true } }) : null;
  const [catalog, rows, preview] = await Promise.all([
    Promise.all(documentaryCatalog.map(async entry => ({
      entry, binding: await resolveDocumentaryBinding(atelierPrisma, entry),
    }))),
    readAssociations(atelierPrisma, true),
    viewer ? projectDocumentaryCollection(atelierPrisma, { userId: viewer.id, email: viewer.email }) : [],
  ]);

  return <main className={styles.administration}>
    <Link href="/admin/institutional-access">Institutional Access Register</Link>
    <h1>Edition 04 documentary administration</h1>
    {result === "saved" && <p role="status">Placement saved.</p>}
    {result === "conflict" && <p role="alert">Placement could not be saved. Review the current binding and revision before retrying.</p>}
    <h2>Publication catalog</h2>
    <ul>
      {catalog.map(({ entry, binding }) => <li key={entry.reference}>
        <h3>{entry.title} · {entry.reference} · {entry.version}</h3>
        {binding ? <form action={place.bind(null, "ADD")}>
          <p>Eligible binding · <code>{binding.digest}</code></p>
          <input type="hidden" name="reference" value={entry.reference} />
          <input type="hidden" name="revision" value="0" />
          <input type="hidden" name="digest" value={binding.digest} />
          <input type="hidden" name="versionId" value={binding.versionId ?? ""} />
          <label>Context <select name="context">
            {documentaryContexts.map(context => <option key={context.key} value={context.key}>{context.title}</option>)}
          </select></label>{" "}
          <label>Position <input required type="number" name="position" min="1" max="2147483647" defaultValue="1" /></label>{" "}
          <button>Add placement</button>
        </form> : <p>{entry.kind === "TOV_REVISION" ? "Canonical publication unavailable." : "Exact issued binding unavailable."}</p>}
      </li>)}
    </ul>
    <h2>Placements</h2>
    {rows.length === 0 && <p>No placements.</p>}
    <ul>{rows.map(row => {
      const binding = catalog.find(item => item.entry.reference === row.publicationReference)?.binding;
      const canRestore = binding?.digest === row.publicationDigest && binding.versionId === row.instrumentVersionId;
      return <li key={row.id}>
        <p>{row.publicationReference} · {row.contextKey} · revision {row.rowRevision} · {row.removedAt ? "Removed" : "Active"}</p>
        <form action={place.bind(null, row.removedAt ? "RESTORE" : "REORDER")}>
          <input type="hidden" name="reference" value={row.publicationReference} />
          <input type="hidden" name="context" value={row.contextKey} />
          <input type="hidden" name="revision" value={row.rowRevision} />
          <input type="hidden" name="digest" value={row.publicationDigest} />
          <input type="hidden" name="versionId" value={row.instrumentVersionId ?? ""} />
          <label>Position <input required type="number" name="position" min="1" max="2147483647" defaultValue={row.position} /></label>{" "}
          {row.removedAt ? <button disabled={!canRestore}>Restore placement</button> : <>
            <button>Update position</button>{" "}
            <button formAction={place.bind(null, "REMOVE")}>Remove placement</button>
          </>}
        </form>
      </li>;
    })}</ul>
    <h2>Recipient preview</h2>
    <form>
      <label>Canonical recipient email <input type="email" name="recipient" required defaultValue={email} /></label>{" "}
      <button>Preview</button>
    </form>
    {email && (preview.length ? <ul>{preview.map(document => <li key={document.reference}>
      {document.title} · {document.reference} · {document.version} · {document.contexts.join(", ")}
    </li>)}</ul> : <p>No eligible documents for this recipient.</p>)}
  </main>;
}
