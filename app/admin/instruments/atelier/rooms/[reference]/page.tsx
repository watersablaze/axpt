import Link from "next/link";
import styles from "../../atelier.module.css";
import { atelierWhere } from "@/domains/instruments/atelier/commands";
import { randomUUID } from "node:crypto";
import { establishRoomAccess, listRoomGrants, changeRoomAccess, openReviewRoom, closeReviewRoom, establishTovAccess } from "@/domains/instruments/studio-room/roomAccess";
import { sendRoomInvitation } from "@/domains/instruments/studio-room/roomInvitation";
import { prisma } from "@/infrastructure/db/prisma";
import { notFound, redirect } from "next/navigation";
import { addRoomEdition, pinCanonicalRoomPublication, establishStudioRoom, findStudioRoom, loadRoomEntries, roomLibrary, roomReference, veteransRoomInventory } from "@/domains/instruments/studio-room/room";
import RoomView from "../../../../../studio-room/[reference]/RoomView";
import { field, requireAtelierOperator } from "../../operator";

export const dynamic = "force-dynamic";

async function establish(reference: string, form: FormData) {
  "use server";
  const actor = await requireAtelierOperator();
  try {
    await establishStudioRoom(actor, {
      reference, title: field(form, "title"), purpose: field(form, "purpose"),
      origin: field(form, "origin"), audience: field(form, "audience"),
    });
  } catch {
    redirect("/admin/instruments/atelier/rooms/" + reference + "?status=establish-error");
  }
  redirect("/admin/instruments/atelier/rooms/" + reference + "?status=established");
}

async function curate(reference: string, form: FormData) {
  "use server";
  await requireAtelierOperator();
  try {
    await addRoomEdition(reference, field(form, "versionId"), Number(field(form, "position")));
  } catch {
    redirect("/admin/instruments/atelier/rooms/" + reference + "?status=pin-error");
  }
  redirect("/admin/instruments/atelier/rooms/" + reference + "?status=pinned");
}

async function curateCanonical(reference: string, kind: "profile" | "profile-04" | "tov" | "bafoula") {
  "use server";
  await requireAtelierOperator();
  try {
    await pinCanonicalRoomPublication(reference, kind);
  } catch {
    redirect("/admin/instruments/atelier/rooms/" + reference + "?status=pin-error");
  }
  redirect("/admin/instruments/atelier/rooms/" + reference + "?status=pinned");
}

async function manage(reference: string, operation: "grant" | "grant-tov" | "open" | "close" | "renew" | "revoke", id: string, form: FormData) {
  "use server";
  const actor = await requireAtelierOperator();
  if (operation === "grant") await establishRoomAccess(reference, actor, field(form, "email").toLowerCase(), Number(field(form, "days")));
  if (operation === "grant-tov") await establishTovAccess(actor, field(form, "email").toLowerCase(), Number(field(form, "days")));
  if (operation === "open") await openReviewRoom(reference);
  if (operation === "close") await closeReviewRoom(reference);
  if (operation === "renew" || operation === "revoke") {
    await changeRoomAccess(reference, id, actor, operation, field(form, operation === "renew" ? "days" : "reason"));
  }
  redirect("/admin/instruments/atelier/rooms/" + reference);
}

async function invite(reference: string, id: string, key: string, form: FormData) {
  "use server";
  const actor = await requireAtelierOperator();
  if (field(form, "confirmed") !== "yes") throw new Error("Confirmation required");
  const result = await sendRoomInvitation(reference, id, actor, key, {
    subject: field(form, "subject"), salutation: field(form, "salutation"), message: field(form, "message"),
    closing: field(form, "closing"), signature: field(form, "signature"),
  });
  redirect("/admin/instruments/atelier/rooms/" + reference + "?delivery=" + encodeURIComponent(result.status));
}

export default async function RoomAdmin({ params, searchParams }: { params: Promise<{ reference: string }>; searchParams: Promise<{ reviewer?: string; delivery?: string; status?: string }> }) {
  await requireAtelierOperator();
  const { reference } = await params;
  if (!roomReference.test(reference)) notFound();
  const room = await findStudioRoom(reference);
  const { reviewer, delivery, status } = await searchParams;

  if (!room) return <main className={styles.workspace}>
    <Link href="/admin/instruments/atelier#rooms">I—STUDIO / Rooms</Link>
    <section>
    <p className={styles.studioEyebrow}>ROOM ESTABLISHMENT</p>
    <h1>Establish Studio Room {reference}</h1>
    {status === "establish-error" &&
      <p role="alert" className={styles.actionError}>
        Room establishment failed. Check the institutional
        particulars and your creation authority.
      </p>}
    <form action={establish.bind(null, reference)}>
      <label>Title <input name="title" maxLength={200} required /></label>
      <label>Purpose <textarea name="purpose" maxLength={4000} required /></label>
      <label>Institutional origin <input name="origin" maxLength={191} required /></label>
      <label>Audience <input name="audience" maxLength={191} required /></label>
      <button>Establish draft Room</button>
    </form>
    </section>
  </main>;
  const email = typeof reviewer === "string" && reviewer.length <= 254 ? reviewer.trim().toLowerCase() : "";
  const user = email ? await prisma.user.findUnique({ where: { email }, select: { id: true, email: true } }) : null;
  const [library, entries, grants] = await Promise.all([
    user ? roomLibrary(room, { userId: user.id, email: user.email }, true) : roomLibrary(room),
    loadRoomEntries(room.roomId),
    listRoomGrants(room.roomId),
  ]);
  const issuedInstruments = room.state === "DRAFT"
    ? await prisma.institutionalInstrument.findMany({
        where: atelierWhere,
        orderBy: { title: "asc" },
        select: {
          title: true,
          reference: true,
          versions: {
            where: { status: "ISSUED" },
            orderBy: { number: "desc" },
            select: { id: true, number: true },
          },
        },
      })
    : [];

  const editionChoices = issuedInstruments.flatMap(item =>
    item.versions.map(version => ({
      id: version.id,
      reference: item.reference,
      label: item.title + " · Edition " +
        String(version.number).padStart(2, "0"),
      number: version.number,
    }))
  ).filter(item => reference !== "FW-SR-VT-001" ||
    (item.number === 1 &&
      veteransRoomInventory.some(ref => ref === item.reference) &&
      !["FW-PROFILE-2026-001", "BAF-SAI-2026-001",
        "FW-TOV-2026-001"].includes(item.reference)));

  const deliveries = grants.length ? await prisma.profileAccessNoticeDelivery.findMany({
    where: { grantId: { in: grants.map(grant => grant.id) } },
    select: { id: true, grantId: true, attemptedAt: true, status: true }, orderBy: { attemptedAt: "desc" },
  }) : [];
  return <>
    <main className={styles.workspace}>
    <Link href="/admin/instruments/atelier#rooms">I—STUDIO / Rooms</Link>
    <header className={styles.studioMasthead}>
      <p className={styles.studioEyebrow}>
        {room.originLabel} / INSTITUTIONAL ROOM
      </p>
      <h1>{room.title}</h1>
      <p>{room.audienceLabel} · {room.state}</p>
      <small>{reference}</small>
    </header>
    <nav className={styles.workspaceNav}>
      <a href="#composition">Composition</a>
      <a href="#circulation">Circulation</a>
      <a href="#room-preview">Administrator preview</a>
    </nav>
    {status === "established" &&
      <p role="status" className={styles.actionSuccess}>
        Draft Room established.
      </p>}
    {status === "pinned" &&
      <p role="status" className={styles.actionSuccess}>
        Publication pin recorded.
      </p>}
    {status === "pin-error" &&
      <p role="alert" className={styles.actionError}>
        Publication could not be pinned. Check edition readiness,
        inventory position and documentary requirements.
      </p>}
    <section id="composition" aria-label="Room composition">
      <div className={styles.sectionHeading}>
        <h2>Publication collection</h2>
        <span>{entries.length}{reference === "FW-SR-VT-001" ?
          " / 12" : ""} pinned</span>
      </div>
      {room.state === "DRAFT" && <form action={curate.bind(null, reference)}>
        <label>Select an issued publication
          <select name="versionId" required defaultValue="">
            <option value="" disabled>Choose from the Library</option>
            {editionChoices.map(item => (
              <option key={item.id} value={item.id}>
                {item.label} · {item.reference}
              </option>
            ))}
          </select>
        </label>
        <label>Library position <input name="position" type="number" min={1} required /></label>
        <button disabled={!editionChoices.length}>
          Add publication to Room
        </button>
        {!editionChoices.length &&
          <p>No eligible issued editions are currently available.</p>}
      </form>}
      {room.state === "DRAFT" && <form action={curateCanonical.bind(null, reference, reference === "FW-SR-VT-001" ? "profile-04" : "profile")}>
        <button>Pin French-Ward Profile Edition {reference === "FW-SR-VT-001" ? "04" : "03"} at position 2</button>
      </form>}
      {room.state === "DRAFT" && <form action={curateCanonical.bind(null, reference, "tov")}>
        <button>Pin Gold Supply &amp; Transaction Overview revision 04 at position 7</button>
      </form>}
      {room.state === "DRAFT" && <form action={curateCanonical.bind(null, reference, "bafoula")}>
        <button>Pin issued Bafoula Source Authority Edition 01 at position 3</button>
      </form>}
      <form>
        <label>Named reviewer <input name="reviewer" type="email" defaultValue={email} maxLength={254} required /></label>
        <button>Check publication eligibility</button>
      </form>
      {email && !user && <p>No existing recipient matches this address.</p>}
      {user && <p>{library?.length ?? 0} library publications currently authorized for this reviewer.</p>}
      {reference === "FW-SR-VT-001" && <ol>{veteransRoomInventory.map((item, index) => <li key={item}>
        {item} · {entries.some(entry => entry.position === index + 1) ? (user ? library?.some(publication => publication.reference === item) ? "Eligible" : "Not available to reviewer" : "Pin recorded") : "Awaiting pin"}
      </li>)}</ol>}
    </section>
    <section id="circulation" aria-label="Room circulation">
      <h2>Independent Room access</h2>
      {delivery && /^[A-Za-z_-]{1,40}$/.test(delivery) && <p role="status">Correspondence outcome · {delivery}</p>}
      {room.state !== "CLOSED" && <form action={manage.bind(null, reference, "grant", "")}>
        <label>Existing reviewer email <input name="email" type="email" defaultValue={email} required /></label>
        <label>Access days <input name="days" type="number" min={1} max={30} required /></label>
        <button>Establish Room access</button>
      </form>}
      {email && user && <form action={manage.bind(null, reference, "grant-tov", "")}>
        <input type="hidden" name="email" value={email} />
        <label>TOV access days <input name="days" type="number" min={1} max={30} required /></label>
        <button>Authorize {email} for Transaction Overview revision 04</button>
      </form>}
      {room.state === "DRAFT" && <form action={manage.bind(null, reference, "open", "")}><button>Open review Room</button></form>}
      {room.state === "OPEN" && <form action={manage.bind(null, reference, "close", "")}>
        <label><input required type="checkbox" /> Confirm Room closure</label><button>Close Room</button>
      </form>}
      {grants.map(grant => <article key={grant.id}>
        <h3>{grant.recipientEmail}</h3>
        <p>{grant.revokedAt ? "Revoked" : "Expires " + grant.expiresAt.toISOString()}</p>
        {deliveries.filter(item => item.grantId === grant.id).map(item => <p key={item.id}>
          Correspondence · {item.status} · {item.attemptedAt.toISOString()}
        </p>)}
        {!grant.revokedAt && <>
          <form action={manage.bind(null, reference, "renew", grant.id)}>
            <label>New duration in days <input name="days" type="number" min={1} max={30} required /></label><button>Renew Room access</button>
          </form>
          <form action={manage.bind(null, reference, "revoke", grant.id)}>
            <label>Reason <input name="reason" maxLength={500} required /></label><button>Revoke Room access</button>
          </form>
          {room.state === "OPEN" && grant.expiresAt > new Date() && <form action={invite.bind(null, reference, grant.id, randomUUID())}>
            <label>Subject <input name="subject" defaultValue={"AXPT | " + room.title} required /></label>
            <label>Salutation <input name="salutation" required /></label>
            <label>Personal invitation <textarea name="message" required /></label>
            <label>Closing <input name="closing" defaultValue="Respectfully," required /></label>
            <label>Signature <input name="signature" defaultValue="French-Ward Institutional Correspondence" required /></label>
            <label><input type="checkbox" name="confirmed" value="yes" required /> Confirm dispatch to {grant.recipientEmail}</label>
            <button>Send Room invitation</button>
          </form>}
        </>}
      </article>)}
    </section>
    </main>
    <div id="room-preview">
      <RoomView room={room} library={library ?? []} />
    </div>
  </>;
}
