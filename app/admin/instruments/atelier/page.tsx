import { inspectDocumentBinding } from "@/domains/instruments/atelier/document";
import { invitationReadiness } from "@/domains/instruments/atelier/access";
import Link from "next/link";
import { redirect } from "next/navigation";
import { atelierPrisma as prisma } from "@/domains/instruments/atelier/db";
import { atelierWhere, createDocumentaryInstrument } from "@/domains/instruments/atelier/commands";
import { atelierRegister } from "@/domains/instruments/atelier/paths";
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

export default async function Register({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireAtelierOperator();
  const [{ status }, instruments, storageAvailable, readiness] = await Promise.all([
    searchParams,
    prisma.institutionalInstrument.findMany({
      where: atelierWhere, orderBy: { updatedAt: "desc" },
      select: { id: true, title: true, reference: true, status: true },
    }),
    inspectDocumentBinding(),
    invitationReadiness(),
  ]);

  return (
    <main className={styles.workspace}>
      <h1>Instrument Register</h1>
      <p>Document storage · {storageAvailable ? "Connected" : "Connection could not be verified"}<br />
        Invitation dispatch prerequisites · {readiness.transport && readiness.encryption && readiness.ledger
          ? "Configured"
          : [!readiness.transport && "sender or transport unavailable", !readiness.encryption && "encryption unavailable",
             !readiness.ledger && "delivery ledger unavailable"].filter(Boolean).join(", ")}</p>
      <section>
        <h2>New documentary instrument</h2>
        {status === "create" && <p role="status">Creation failed. Check the particulars and use an unused reference.</p>}
        <form action={create} className={styles.fields}>
          <label>Reference <input name="reference" minLength={3} maxLength={80} pattern="[A-Za-z0-9][A-Za-z0-9\-]{2,79}" required /></label>
          <label>Title <input name="title" maxLength={191} required /></label>
          <label>Institutional origin <input name="origin" maxLength={191} required /></label>
          <button type="submit">Create draft</button>
        </form>
      </section>
      <section>
        <h2>Instruments</h2>
        {instruments.length === 0 && <p>No instruments have been established here.</p>}
        <ul>{instruments.map(item => (
          <li key={item.id}><Link href={atelierRegister + "/" + item.id}>{item.title}</Link> · {item.reference} · {item.status}</li>
        ))}</ul>
      </section>
    </main>
  );
}
