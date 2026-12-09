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
  await establishStudioRoom(actor, {
    reference, title: field(form, "title"), purpose: field(form, "purpose"),
    origin: field(form, "origin"), audience: field(form, "audience"),
  });
  redirect("/admin/instruments/atelier/rooms/" + reference);
}

async function curate(reference: string, form: FormData) {
  "use server";
  await requireAtelierOperator();
  await addRoomEdition(reference, field(form, "versionId"), Number(field(form, "position")));
  redirect("/admin/instruments/atelier/rooms/" + reference);
}

async function curateCanonical(reference: string, kind: "profile" | "tov" | "bafoula") {
  "use server";
  await requireAtelierOperator();
  await pinCanonicalRoomPublication(reference, kind);
  redirect("/admin/instruments/atelier/rooms/" + reference);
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

export default async function RoomAdmin({ params, searchParams }: { params: Promise<{ reference: string }>; searchParams: Promise<{ reviewer?: string; delivery?: string }> }) {
  await requireAtelierOperator();
  const { reference } = await params;
  if (!roomReference.test(reference)) notFound();
  const room = await findStudioRoom(reference);
  if (!room) return <main>
    <h1>Establish Studio Room {reference}</h1>
    <form action={establish.bind(null, reference)}>
      <label>Title <input name="title" maxLength={200} required /></label>
      <label>Purpose <textarea name="purpose" maxLength={4000} required /></label>
      <label>Institutional origin <input name="origin" maxLength={191} required /></label>
      <label>Audience <input name="audience" maxLength={191} required /></label>
      <button>Establish draft Room</button>
    </form>
  </main>;
  const { reviewer, delivery } = await searchParams;
  const email = typeof reviewer === "string" && reviewer.length <= 254 ? reviewer.trim().toLowerCase() : "";
  const user = email ? await prisma.user.findUnique({ where: { email }, select: { id: true, email: true } }) : null;
  const [library, entries, grants] = await Promise.all([
    user ? roomLibrary(room, { userId: user.id, email: user.email }, true) : roomLibrary(room),
    loadRoomEntries(room.roomId),
    listRoomGrants(room.roomId),
  ]);
  const deliveries = grants.length ? await prisma.profileAccessNoticeDelivery.findMany({
    where: { grantId: { in: grants.map(grant => grant.id) } },
    select: { id: true, grantId: true, attemptedAt: true, status: true }, orderBy: { attemptedAt: "desc" },
  }) : [];
  return <>
    <section aria-label="Room administration">
      <h2>Administrator preview · {room.state}</h2>
      {room.state === "DRAFT" && <form action={curate.bind(null, reference)}>
        <label>Issued edition ID <input name="versionId" required /></label>
        <label>Library position <input name="position" type="number" min={1} required /></label>
        <button>Save edition pin</button>
      </form>}
      {room.state === "DRAFT" && <form action={curateCanonical.bind(null, reference, "profile")}>
        <button>Pin French-Ward Profile Edition 03 at position 2</button>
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
    <RoomView room={room} library={library ?? []} />
  </>;
}
