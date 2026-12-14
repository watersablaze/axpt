import { inspectDocumentBinding } from "@/domains/instruments/atelier/document";
import { invitationReadiness } from "@/domains/instruments/atelier/access";
import Link from "next/link";
import { redirect } from "next/navigation";
import { atelierPrisma as prisma } from "@/domains/instruments/atelier/db";
import { atelierWhere, createDocumentaryInstrument } from "@/domains/instruments/atelier/commands";
import { atelierRegister, atelierWorkspace } from "@/domains/instruments/atelier/paths";
import { field, requireAtelierOperator } from "./operator";
import styles from "./atelier.module.css";

async function create(form: FormData) {
  "use server";
  const actor = await requireAtelierOperator();
  let id: string;
  try {
    const instrument = await createDocumentaryInstrument(prisma, actor.userId, field(form, "reference").toUpperCase(), field(form, "title"), field(form, "origin"));
    id = instrument.id;
  } catch {
    redirect(atelierRegister + "?status=create");
  }
  redirect(atelierRegister + "/" + id);
}


async function beginRoom(form: FormData) {
  "use server";
  await requireAtelierOperator();

  const reference = field(form, "reference").toUpperCase();

  if (!/^[A-Z0-9][A-Z0-9-]{2,79}$/.test(reference)) {
    redirect(atelierRegister + "?status=room#rooms");
  }

  redirect(atelierRegister + "/rooms/" + reference);
}

const states = ["DRAFT", "ISSUED", "SUPERSEDED", "ARCHIVED"] as const;
const representations = ["DOCUMENTARY", "NATIVE", "HYBRID"] as const;

function choice<T extends string>(value: unknown, options: readonly T[]) {
  return options.find(option => option === value);
}

export default async function Register({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAtelierOperator();
  const [filters, instruments, storageAvailable, readiness] = await Promise.all([
    searchParams,
    prisma.institutionalInstrument.findMany({
      where: atelierWhere, orderBy: { updatedAt: "desc" },
      select: {
        id: true, title: true, reference: true, currentVersion: true,
        parties: { where: atelierWhere.parties.some, select: { displayName: true } },
        versions: {
          orderBy: { number: "desc" },
          select: { number: true, status: true, nativePublication: { select: { mode: true } } },
        },
      },
    }),
    inspectDocumentBinding(),
    invitationReadiness(),
  ]);

  const rooms = await prisma.$queryRaw<{
    reference: string;
    state: string;
    title: string;
    audienceLabel: string;
    originLabel: string;
    publicationCount: number;
  }[]>`
    SELECT m.reference, m.state, c.title,
      m."audienceLabel", m."originLabel",
      (SELECT count(*)::integer
        FROM "StudioRoomPublication" p
        WHERE p."roomId" = m."roomId") AS "publicationCount"
    FROM "StudioRoomManifest" m
    JOIN "CommunicationOperationalRoom" r ON r.id = m."roomId"
    JOIN "CommunicationConversation" c ON c.id = r."conversationId"
    ORDER BY m.reference
  `;

  const query = typeof filters.q === "string" ? filters.q.trim().slice(0, 191) : "";
  const origin = typeof filters.origin === "string" ? filters.origin : "";
  const state = choice(filters.state, states);
  const representation = choice(filters.representation, representations);
  const origins = [...new Set(instruments.flatMap(item => item.parties.map(party => party.displayName)))].sort();
  const needle = query.toLowerCase();
  const results = instruments.flatMap(item => {
    if (origin && !item.parties.some(party => party.displayName === origin)) return [];
    if (![item.reference, item.title, ...item.parties.map(party => party.displayName)]
      .some(value => value.toLowerCase().includes(needle))) return [];
    const matches = item.versions.filter(version =>
      (!state || state === version.status) &&
      (!representation || representation === (version.nativePublication?.mode ?? "DOCUMENTARY")));
    return matches.length ? [{ ...item, matches }] : [];
  });

  return (
    <main className={styles.workspace}>

      <header className={styles.studioMasthead}>
        <p className={styles.studioEyebrow}>AXPT / ADMINISTRATION</p>
        <h1>I—STUDIO</h1>
          <Link href="/admin/instruments/atelier/profile-edition-04">French-Ward publication operations</Link>
        <p>Institutional creation &amp; circulation</p>
      </header>

      <nav className={styles.studioGrid}
        aria-label="Instrument Studio">
        <Link href="#library">
          <strong>Library</strong>
          <span>Publications &amp; documentary records</span>
        </Link>
        <Link href="#atelier">
          <strong>Atelier</strong>
          <span>Composition &amp; establishment</span>
        </Link>
        <Link href="#rooms">
          <strong>Rooms</strong>
          <span>Curated institutional environments</span>
        </Link>
        <Link href="#circulation">
          <strong>Circulation</strong>
          <span>Authorization &amp; correspondence</span>
        </Link>
      </nav>

      <section id="rooms">
        <div className={styles.sectionHeading}>
          <h2>Institutional Rooms</h2>
          <span>{rooms.length} established</span>
        </div>

        <div className={styles.roomGrid}>
          {rooms.map(room => (
            <Link key={room.reference}
              className={styles.roomCard}
              href={atelierRegister + "/rooms/" + room.reference}>
              <span>{room.originLabel}</span>
              <strong>{room.title}</strong>
              <span>{room.audienceLabel}</span>
              <div className={styles.roomMeta}>
                <span>{room.publicationCount} publications</span>
                <span>{room.state}</span>
              </div>
              <small>{room.reference}</small>
            </Link>
          ))}
        </div>

        {!rooms.some(room => room.reference === "FW-SR-VT-001") &&
          <Link href={atelierRegister + "/rooms/FW-SR-VT-001"}>
            Establish Veterans Trust Studio Room
          </Link>}

        <details className={styles.editorPanel}>
          <summary>+ New Room</summary>
          {filters.status === "room" &&
            <p role="alert">Enter a valid, unique Room reference.</p>}
          <form action={beginRoom}>
            <label>Room reference
              <input name="reference" required minLength={3}
                maxLength={80}
                pattern="[A-Za-z0-9][A-Za-z0-9-]{2,79}"
                placeholder="FW-SR-..." />
            </label>
            <button type="submit">Continue to establishment</button>
          </form>
        </details>
      </section>

      <section>
        <h2>Institutional publication preparation</h2>
        <Link href={atelierRegister + "/bafoula-issuance"}>
          Bafoula Source Authority · Edition 01
        </Link>
        <Link href={atelierRegister + "/standing-sco"}>
          Standing Soft Corporate Offer · Edition 01
        </Link>
      </section>

      <p>Document storage · {storageAvailable ? "Connected" : "Connection could not be verified"}<br />
        Invitation dispatch prerequisites · {readiness.transport && readiness.encryption && readiness.ledger
          ? "Configured"
          : [!readiness.transport && "sender or transport unavailable", !readiness.encryption && "encryption unavailable",
             !readiness.ledger && "delivery ledger unavailable"].filter(Boolean).join(", ")}</p>
      <section id="atelier">
        <h2>Atelier · New instrument</h2>
        {filters.status === "create" && <p role="status">Creation failed. Check the particulars and use an unused reference.</p>}
        <form action={create} className={styles.fields}>
          <label>Reference <input name="reference" minLength={3} maxLength={80} pattern="[A-Za-z0-9][A-Za-z0-9\-]{2,79}" required /></label>
          <label>Title <input name="title" maxLength={191} required /></label>
          <label>Institutional origin <input name="origin" maxLength={191} required /></label>
          <button type="submit">Create draft</button>
        </form>
      </section>
      <section id="library">
        <h2>Publication Library</h2>
        <form method="get" action={atelierRegister} className={styles.fields}>
          <label>Search <input type="search" name="q" defaultValue={query} maxLength={191} placeholder="Title, reference, or origin" /></label>
          <label>Institutional origin <select name="origin" defaultValue={origin}>
            <option value="">All origins</option>
            {origins.map(value => <option key={value}>{value}</option>)}
          </select></label>
          <label>Representation <select name="representation" defaultValue={representation ?? ""}>
            <option value="">All representations</option>
            {representations.map(value => <option key={value} value={value}>{value.toLowerCase()}</option>)}
          </select></label>
          <label>Publication state <select name="state" defaultValue={state ?? ""}>
            <option value="">All states</option>
            {states.map(value => <option key={value} value={value}>{value.toLowerCase()}</option>)}
          </select></label>
          <button type="submit">Apply filters</button>
          <Link href={atelierRegister}>Clear filters</Link>
        </form>
        <p>{results.length} {results.length === 1 ? "instrument" : "instruments"}</p>
        {!results.length && <p>{instruments.length ? "No instruments match these filters." : "No instruments have been established here."}</p>}
        <ul className={styles.registerResults}>{results.map(item => (
          <li key={item.id}>
            <strong><Link href={atelierWorkspace(item.id, item.currentVersion)}>{item.title}</Link></strong>
            <p>{item.reference} · {item.parties.map(party => party.displayName).join(", ")}</p>
            <p>Current edition {item.currentVersion} · Drafts {item.versions.filter(version => version.status === "DRAFT").map(version => version.number).join(", ") || "none"}</p>
            <div className={styles.workspaceNav}>{item.matches.map(version => (
              <Link key={version.number} href={atelierWorkspace(item.id, version.number)}>
                Edition {version.number} · {(version.nativePublication?.mode ?? "DOCUMENTARY").toLowerCase()} · {version.status.toLowerCase()}
              </Link>
            ))}</div>
          </li>
        ))}</ul>
      </section>

      <section id="circulation">
        <h2>Circulation</h2>
        <p>Manage independent Room access and
          publication-specific reviewer authorization.</p>
        {rooms.map(room => (
          <Link key={room.reference}
            href={atelierRegister + "/rooms/" +
              room.reference + "#circulation"}>
            {room.title} · Room circulation
          </Link>
        ))}
        {instruments.filter(item =>
          item.versions.some(v => v.status === "ISSUED")
        ).map(item => (
          <div key={item.id}>
            {item.versions.filter(v =>
              v.status === "ISSUED"
            ).map(v => (
              <Link key={v.number}
                href={atelierWorkspace(item.id, v.number) +
                  "#circulation"}>
                {item.title} · Edition {v.number} · Access
              </Link>
            ))}
          </div>
        ))}
      </section>
    </main>
  );
}
