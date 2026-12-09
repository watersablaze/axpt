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
      <h1>Instrument Register</h1>
      <Link href={atelierRegister + "/bafoula-issuance"}>Review Bafoula Source Authority Edition 01</Link>
      <Link href={atelierRegister + "/rooms/FW-SR-VT-001"}>Veterans Trust Studio Room</Link>
      <Link href={atelierRegister + "/standing-sco"}>Review Standing SCO for native establishment</Link>
      <p>Document storage · {storageAvailable ? "Connected" : "Connection could not be verified"}<br />
        Invitation dispatch prerequisites · {readiness.transport && readiness.encryption && readiness.ledger
          ? "Configured"
          : [!readiness.transport && "sender or transport unavailable", !readiness.encryption && "encryption unavailable",
             !readiness.ledger && "delivery ledger unavailable"].filter(Boolean).join(", ")}</p>
      <section>
        <h2>New instrument</h2>
        {filters.status === "create" && <p role="status">Creation failed. Check the particulars and use an unused reference.</p>}
        <form action={create} className={styles.fields}>
          <label>Reference <input name="reference" minLength={3} maxLength={80} pattern="[A-Za-z0-9][A-Za-z0-9\-]{2,79}" required /></label>
          <label>Title <input name="title" maxLength={191} required /></label>
          <label>Institutional origin <input name="origin" maxLength={191} required /></label>
          <button type="submit">Create draft</button>
        </form>
      </section>
      <section>
        <h2>Instruments</h2>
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
    </main>
  );
}
