import Link from "next/link";
import { prisma } from "@/infrastructure/db/prisma";
import {
  KOMAAS_FOUNDATIONAL,
  resolveKomaasFoundationalParticipation,
} from "@/domains/instruments/access/komaasFoundationalParticipation";
import { requireChambersAdministrator } from "../requireChambersAdministrator";
import { ParticipationControls } from "./ParticipationControls";
import styles from "../chambers.module.css";

const people = [
  { key: "komana", name: "King Komana" },
  { key: "jamal", name: "Jamal J. Ward" },
] as const;

export default async function KomaasAdminPage() {
  await requireChambersAdministrator();
  const pin = process.env.KOMAAS_FOUNDATIONAL_AGREEMENT_SHA256;
  const enabled = process.env.KOMAAS_FOUNDATIONAL_PARTICIPATION_ENABLED === "true" &&
    Boolean(pin && /^[0-9a-f]{64}$/.test(pin));
  const now = new Date();
  const participants = await Promise.all(people.map(async person => {
    const target = KOMAAS_FOUNDATIONAL.recipients[person.key];
    const user = await prisma.user.findUnique({ where: { id: target.id }, select: { email: true } });
    if (user?.email !== target.email) {
      return { ...person, standing: "Canonical identity unavailable", canManage: false };
    }
    const state = await resolveKomaasFoundationalParticipation({
      client: prisma, userId: target.id, email: target.email, now,
    });
    const standing = state.stage === "INVITED" ? "Invited"
      : state.stage === "ACKNOWLEDGED" ? "Acknowledged"
      : state.reason === "INVITATION_REVOKED" ? "Revoked"
      : state.reason === "INVITATION_EXPIRED" ? "Expired"
      : state.reason === "NO_ACTIVE_INVITATION" ? "Eligible to prepare"
      : "Participation unavailable";
    return { ...person, standing, canManage: enabled, invitationId: state.invitationId };
  }));

  return <section className={styles.workspace}>
    <Link href="/admin/chambers">Chambers</Link>
    <h1>Komaas Chamber</h1>
    <p>Partnership Agreement · <strong>{KOMAAS_FOUNDATIONAL.reference}</strong></p>
    <h2>Administrator review</h2>
    <nav aria-label="Presentation review">
      <ul>
        <li><Link href="/admin/chambers/komaas/review/orientation">First-time orientation</Link></li>
        <li><Link href="/admin/chambers/komaas/review/chamber">Komaas Home, Network and Matters</Link></li>
        <li><Link href="/admin/chambers/komaas/review/nomination">Komaas LOE nomination</Link></li>
        <li><Link href="/french-ward/home?chambersReview=1">French-Ward Home and LOE invitations</Link></li>
        <li><Link href="/admin/chambers/komaas/review/recipient">Recipient Letter of Expression and intake form</Link></li>
      </ul>
    </nav>
    <h2>Foundational participants</h2>
    <p>Record access here. Distribute entrance links separately after your review.</p>
    <ul className={styles.participants}>
      {participants.map(person => <li key={person.key}>
        <h3>{person.name}</h3>
        <ParticipationControls key={person.standing + (person.invitationId ?? "")} person={person.key}
          standing={person.standing} canManage={person.canManage} />
      </li>)}
    </ul>
  </section>;
}
