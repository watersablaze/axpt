import { randomUUID } from "node:crypto";
import { establishStandaloneProfile04Permission, prepareStandaloneProfile04Notice, renewStandaloneProfile04Permission, sendStandaloneProfile04Notice } from "@/domains/institutions/french-ward/profileEdition04/studioAccess";
import { redirect } from "next/navigation";
import Link from "next/link";
import { atelierPrisma } from "@/domains/instruments/atelier/db";
import { issueEdition } from "@/domains/instruments/atelier/commands";
import { loadStudioProfile04, prepareStudioProfile04, issuedStudioProfile04, prepareProfile04FinalCorrections, profile04DraftBeforeFinalCorrections } from "@/domains/institutions/french-ward/profileEdition04/studioPublication";
import { tovRevision04Available, withdrawTovRevision04 } from "@/domains/institutions/french-ward/tovStanding";
import { edition04 } from "@/domains/institutions/french-ward/profileEdition04/composition";
import { documentaryCatalog, projectDocumentaryCollection, readAssociations, resolveDocumentaryBinding } from "@/domains/institutions/french-ward/profileEdition04/documentaryCollection";
import { changeDocumentaryPlacement } from "@/domains/institutions/french-ward/profileEdition04/documentaryCommands";
import { invitationSender } from "@/domains/instruments/atelier/correspondenceTransport";
import InvitationComposer from "../[id]/invitation/[grantId]/InvitationComposer";
import styles from "../atelier.module.css";
import { field, requireAtelierOperator } from "../operator";

const path = "/admin/instruments/atelier/profile-edition-04";

const approvedDeskPlacements = [
  { reference: "FW-TOV-2026-001", version: 4, position: 1 },
  { reference: "FW-AOI-2024-001", version: 1, position: 2 },
] as const;

async function addDeskPlacement(editionDigest: string, form: FormData) {
  "use server";
  const actor = await requireAtelierOperator();
  const approved = approvedDeskPlacements.find(item => item.reference === field(form, "reference"));
  const entry = approved && documentaryCatalog.find(item =>
    item.reference === approved.reference && item.version === approved.version);
  if (!approved || !entry || field(form, "confirmPlacement") !== "yes" ||
      (await issuedStudioProfile04())?.digest !== editionDigest) {
    redirect(path + "?placement=refused#documentary-collection");
  }
  try {
    await changeDocumentaryPlacement(actor, {
      action: "ADD", context: "desk", reference: entry.reference, position: approved.position,
      revision: 0, digest: field(form, "bindingDigest"), versionId: field(form, "bindingVersionId"),
    });
  } catch {
    redirect(path + "?placement=refused#documentary-collection");
  }
  redirect(path + "?placement=saved#documentary-collection");
}

async function execute(operation: "prepare" | "issue" | "withdraw" | "grant" | "amend", form: FormData) {
  "use server";
  const actor = await requireAtelierOperator();
  if (field(form, "confirmed") !== "yes") throw new Error("Explicit confirmation required");
  if (operation === "amend") await prepareProfile04FinalCorrections(actor.userId, field(form, "digest"));
  if (operation === "prepare") await prepareStudioProfile04(actor.userId);
  if (operation === "issue") {
    const edition = await loadStudioProfile04();
    if (!edition?.publication || field(form, "digest") !== edition.publication.digest) throw new Error("Exact reviewed publication required");
    await issueEdition(atelierPrisma, edition.instrument.id, 4, actor.userId, "Authenticated Edition 04 governing decision",
      edition.publication.digest, edition.publication.revision, "");
  }
  if (operation === "grant") {
    const email = field(form, "email").toLowerCase();
    await establishStandaloneProfile04Permission(actor, {
      email, name: field(form, "name"), institution: field(form, "institution"),
      days: Number(field(form, "days")), reason: field(form, "basis"), digest: field(form, "digest"),
      document: field(form, "document"), provision: field(form, "provision") === "yes",
    });
    redirect(path + "?recipient=" + encodeURIComponent(email) + "#reception");
  }
  if (operation === "withdraw") await withdrawTovRevision04(actor.userId);
  redirect(path);
}

async function renewProfile(grantId: string, digest: string, email: string, expectedExpiry: string, form: FormData) {
  "use server";
  const actor = await requireAtelierOperator();
  if (field(form, "confirmed") !== "yes") throw new Error("Explicit renewal confirmation required");
  const returnPath = path + "?recipient=" + encodeURIComponent(email);
  try {
    await renewStandaloneProfile04Permission(actor, {
      grantId, digest, email, expectedExpiry, days: Number(field(form, "days")), reason: field(form, "basis"),
    });
  } catch {
    redirect(returnPath + "&renewal=refused#reception");
  }
  redirect(returnPath + "&renewal=saved#reception");
}

async function dispatch(grantId: string, digest: string, deliveryKey: string, email: string, form: FormData) {
  "use server";
  const actor = await requireAtelierOperator();
  if (field(form, "confirmed") !== "yes") throw new Error("Explicit dispatch confirmation required");
  const delivery = await sendStandaloneProfile04Notice(actor, grantId, digest, deliveryKey, {
    subject: field(form, "subject"), salutation: field(form, "salutation"), message: field(form, "message"),
    closing: field(form, "closing"), signature: field(form, "signature"),
  });
  redirect(path + "?recipient=" + encodeURIComponent(email) + "&delivery=" + encodeURIComponent(delivery.status) + "#correspondence");
}

export const dynamic = "force-dynamic";

export default async function PublicationOperations({ searchParams }: {
  searchParams: Promise<{ recipient?: string; delivery?: string; placement?: string; renewal?: string }>;
}) {
  const actor = await requireAtelierOperator();
  const { recipient, delivery, placement, renewal } = await searchParams;
  const email = typeof recipient === "string" && recipient.length <= 254 ? recipient.trim().toLowerCase() : "";
  const [edition, issued, available] = await Promise.all([loadStudioProfile04(), issuedStudioProfile04(), tovRevision04Available()]);
  const needsAmendment = edition?.version.status === "DRAFT" && edition.publication?.digest === profile04DraftBeforeFinalCorrections.digest &&
    edition.publication.revision === profile04DraftBeforeFinalCorrections.revision;
  const user = issued && email ? await atelierPrisma.user.findUnique({
    where: { email }, select: { id: true, email: true, displayName: true },
  }) : null;
  const grants = issued && email ? await atelierPrisma.institutionalAccessGrant.findMany({
    where: { ...edition04.resource, recipientEmail: email },
    orderBy: [{ issuedAt: "desc" }, { id: "desc" }],
    select: { id: true, expiresAt: true, revokedAt: true, request: { select: { decisionReason: true } } },
  }) : [];
  const active = grants.find(item => !item.revokedAt && item.expiresAt > new Date());
  const notice = issued && active ? await prepareStandaloneProfile04Notice(actor, active.id, issued.digest).catch(() => null) : null;
  const from = invitationSender();
  const attempts = grants.length ? await atelierPrisma.profileAccessNoticeDelivery.findMany({
    where: { grantId: { in: grants.map(grant => grant.id) }, recipientEmail: email },
    orderBy: [{ attemptedAt: "desc" }, { id: "desc" }], take: 25,
    select: { id: true, grantId: true, status: true, attemptedAt: true },
  }) : [];
  const previousAccepted = notice ? await atelierPrisma.profileAccessNoticeDelivery.findFirst({
    where: { grantId: notice.grant.id, recipientEmail: email, status: "ACCEPTED" }, select: { id: true },
  }) : null;
  const desk = notice && user ? await projectDocumentaryCollection(atelierPrisma, {
    userId: user.id, email: user.email,
  }) : [];
  const associations = notice ? await readAssociations(atelierPrisma) : [];
  const documents = notice && user ? (await Promise.all(documentaryCatalog.map(async entry => {
    const binding = await resolveDocumentaryBinding(atelierPrisma, entry);
    if (!binding || !associations.some(item => item.publicationReference === entry.reference &&
      item.publicationVersion === entry.version && item.publicationKind === entry.kind &&
      item.publicationDigest === binding.digest && item.instrumentVersionId === binding.versionId)) return null;
    const latest = await atelierPrisma.institutionalAccessGrant.findFirst({
      where: { ...binding.resource, recipientUserId: user.id, recipientEmail: user.email },
      orderBy: [{ issuedAt: "desc" }, { id: "desc" }],
      select: { expiresAt: true, revokedAt: true },
    });
    return { entry, latest, eligible: desk.some(item => item.reference === entry.reference) };
  }))).flatMap(item => item ? [item] : []) : [];
  const deskRows = issued ? (await readAssociations(atelierPrisma, true))
    .filter(row => row.contextKey === "desk") : [];
  const approvedDesk = issued ? await Promise.all(approvedDeskPlacements.flatMap(approved => {
    const entry = documentaryCatalog.find(item => item.reference === approved.reference && item.version === approved.version);
    if (!entry) return [];
    return [resolveDocumentaryBinding(atelierPrisma, entry).then(binding => ({
      approved, entry, binding, row: deskRows.find(row => row.publicationReference === entry.reference &&
        row.publicationVersion === entry.version && row.publicationKind === entry.kind),
    }))];
  })) : [];
  const choices = documents.filter(item => !item.eligible);
  return <main className={styles.workspace}>
    <Link href="/admin/instruments/atelier">Instrument Register</Link>
    <section aria-label="Publication">
    <h1>French-Ward publication operations</h1>
    <h2>Institutional Profile · Edition 04</h2>
    <p>{issued ? `Issued · ${issued.digest}` : edition?.publication ? `Draft · ${edition.publication.digest}` : "Draft preparation required"}</p>
    {edition?.publication && <nav aria-label="Edition 04 previews">
      {edition.version.status === "DRAFT" && !needsAmendment && <p>
        <Link href={`${path}/preview?digest=${encodeURIComponent(edition.publication.digest)}`}>Preview Institutional Experience</Link>
      </p>}
      <p><Link href={`${path}/preview?digest=${encodeURIComponent(edition.publication.digest)}&view=documentary`}>Preview Documentary View</Link></p>
    </nav>}
    {needsAmendment && <form action={execute.bind(null, "amend")}>
      <input type="hidden" name="digest" value={profile04DraftBeforeFinalCorrections.digest} />
      <label><input type="checkbox" name="confirmed" value="yes" required /> Preserve this revision in the audit record and prepare the approved final editorial corrections</label>{" "}
      <button>Prepare approved amendment</button>
    </form>}
    {!issued && !needsAmendment && <form action={execute.bind(null, edition?.publication ? "issue" : "prepare")}>
      <input type="hidden" name="digest" value={edition?.publication?.digest ?? ""} />
      <label><input type="checkbox" required name="confirmed" value="yes" /> Confirm exact Edition 04 operation</label>{" "}
      <button>{edition?.publication ? "Execute authorized issuance" : "Prepare exact draft"}</button>
    </form>}
    </section>
    {issued && <section id="documentary-collection">
      <h2>Edition 04 Document Desk</h2>
      {placement === "saved" && <p role="status">Desk placement saved.</p>}
      {placement === "refused" && <p role="alert">Desk placement refused. Review the publication binding and current standing.</p>}
      <ol>{approvedDesk.map(({ approved, entry, binding, row }) => <li key={entry.reference}>
        <h3>{entry.title}</h3>
        <p>{entry.reference} · Version {entry.version} · Approved position {approved.position}</p>
        <p>{row ? `${row.removedAt ? "Removed" : "Active"} · Position ${row.position} · Revision ${row.rowRevision}` : "No placement"}</p>
        <p>{binding ? <>Eligible binding · <code>{binding.digest}</code></> : "Exact publication binding unavailable."}</p>
        {row && binding && (row.publicationDigest !== binding.digest || row.instrumentVersionId !== binding.versionId) &&
          <p>Recorded placement binding differs from the current publication.</p>}
        {!row && binding && <form action={addDeskPlacement.bind(null, issued.digest)}>
          <input type="hidden" name="reference" value={entry.reference} />
          <input type="hidden" name="bindingDigest" value={binding.digest} />
          <input type="hidden" name="bindingVersionId" value={binding.versionId ?? ""} />
          <label><input type="checkbox" name="confirmPlacement" value="yes" required /> Confirm this exact Document Desk placement</label>{" "}
          <button>Add {entry.title} to Document Desk</button>
        </form>}
      </li>)}</ol>
    </section>}
    <section id="reception">
      <h2>Standalone reception</h2>
      {!issued ? <p>Reception becomes available after governed issuance of the exact Edition 04 publication.</p> : <>
        <form method="get" action={path + "#reception"}>
          <label>Canonical recipient email <input type="email" name="recipient" defaultValue={email} maxLength={254} required /></label>
          <button>Recognize recipient</button>
        </form>
        {email && <>
          <p>{user ? "Canonical recipient · " + (user.displayName || user.email) : "No canonical recipient matched this email."}</p>
          <h3>Permissions</h3>
          {grants.map(grant => <p key={grant.id}>Profile access · {grant.revokedAt ? "Revoked " + grant.revokedAt.toISOString() :
            grant.expiresAt <= new Date() ? "Expired " + grant.expiresAt.toISOString() : "Expires " + grant.expiresAt.toISOString()}
            {grant.request.decisionReason && " · Basis " + grant.request.decisionReason}</p>)}
          {renewal === "saved" && <p role="status">Profile permission renewed.</p>}
          {renewal === "refused" && <p role="alert">Renewal could not be applied. Review the permission and expiry before retrying.</p>}
          {notice && active && <details>
            <summary>Renew existing Profile permission</summary>
            <p>New expiry is calculated from today. It must extend the current expiry and applies only to Profile access.</p>
            <form action={renewProfile.bind(null, active.id, issued.digest, email, active.expiresAt.toISOString())}>
              <label>New access duration in days <input name="days" type="number" min="1" max="30" required /></label>
              <label>Approved renewal basis <input name="basis" maxLength={500} required /></label>
              <label><input type="checkbox" name="confirmed" value="yes" required /> Confirm renewal of this Profile permission</label>
              <button>Renew Profile access</button>
            </form>
          </details>}
          {(!active || notice) && <form action={execute.bind(null, "grant")}>
            <input type="hidden" name="digest" value={issued.digest} />
            <input type="hidden" name="email" value={email} />
            {notice ? <>
              {choices.length > 0 && <>
                <label>Supporting document <select name="document" required defaultValue="">
                  <option value="" disabled>Select one document</option>
                  {choices.map(({ entry }) => <option key={entry.reference} value={entry.reference}>{entry.title}</option>)}
                </select></label>
              </>}
              {choices.length === 0 && <p>No additional eligible supporting permissions are available to establish.</p>}
            </> : !user && <>
              <label>Verified recipient name <input name="name" maxLength={191} required /></label>
              <label>Verified institution <input name="institution" maxLength={191} required /></label>
              <label><span><input type="checkbox" required name="provision" value="yes" /> Establish the new recipient through institutional PIN access.</span></label>
            </>}
            {(!notice || choices.length > 0) && <>
              <label>Access days <input type="number" name="days" min="1" max="30" required /></label>
              <label>Approved grant basis <input name="basis" maxLength={500} required /></label>
              <label><span><input type="checkbox" required name="confirmed" value="yes" /> Confirm separately authorized permission.</span></label>
              <button>{notice ? "Establish selected supporting permission" : "Establish Edition 04 Profile access"}</button>
            </>}
          </form>}
          {notice && <>
            <Link href={path + "/preview?" + new URLSearchParams({ digest: issued.digest, recipient: email })}>Preview recipient Documentary Desk eligibility</Link>
            <p>{desk.length} eligible supporting documents</p>
            {documents.length > 0 && <ul>{documents.map(({ entry, latest, eligible }) =>
              <li key={entry.reference}>{entry.title} · {eligible ? "Eligible" : "Unavailable"}
                {latest && (latest.revokedAt ? " · Revoked " + latest.revokedAt.toISOString() :
                  " · Expiry " + latest.expiresAt.toISOString())}</li>)}</ul>}
          </>}
        </>}
      </>}
    </section>
    {(notice || attempts.length > 0) && <section id="correspondence">
      <h2>Standalone correspondence</h2>
      {delivery && <p role="status">Last action returned {delivery}.</p>}
      {attempts.length > 0 && <details>
        <summary>Recent dispatch history</summary>
        <ul>{attempts.map(item => <li key={item.id}>{item.status} · {item.attemptedAt.toISOString()} · Permission <code>{item.grantId}</code></li>)}</ul>
      </details>}
      {notice && <p><Link prefetch={false} href={notice.edition.entrance}>Existing recipient entrance</Link> · Permission <code>{notice.grant.id}</code></p>}
      {notice && issued && (from ? <InvitationComposer key={actor.userId + ":" + notice.grant.id}
        draftStorageKey={"istudio:profile-notice:" + actor.userId + ":" + notice.grant.id} resend={Boolean(previousAccepted)} from={from} recipient={notice.grant.recipientEmail} edition={notice.edition}
        defaultDraft={{
          subject: "French-Ward | Institutional Profile Edition 04",
          salutation: "Dear " + notice.grant.request.requesterName.trim().slice(0, 160) + ",",
          message: "I invite you to review the French-Ward Institutional Profile through the secure AXPT entrance below.",
          closing: "Respectfully,", signature: "French-Ward Institutional Correspondence",
        }}
        dispatchAction={dispatch.bind(null, notice.grant.id, issued.digest, randomUUID(), email)} />
        : <p>Configure institutional correspondence before dispatch.</p>)}
    </section>}
    <section aria-label="TOV withdrawal">
    <h2>Transaction Overview · Revision 04</h2>
    <p>{available ? "Available" : "Unavailable"}</p>
    {available && <form action={execute.bind(null, "withdraw")}>
      <label><input type="checkbox" required name="confirmed" value="yes" /> Confirm execution of the recorded governing withdrawal</label>{" "}
      <button>Execute authorized withdrawal</button>
    </form>}
    </section>
  </main>;
}
