import { InvitationComposer } from "./InvitationComposer";
import { chamberDeliveryStanding, chamberInvitationUnexpired } from "@/domains/instruments/access/dispatchKomaasInvitation";
import { invitationSender } from "@/domains/instruments/atelier/correspondenceTransport";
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
    const lastInvitation = state.invitationId ? null : await prisma.domainEvent.findFirst({
      where: { streamType: KOMAAS_FOUNDATIONAL.streamType, streamId: target.id, eventType: KOMAAS_FOUNDATIONAL.invited },
      orderBy: [{ occurredAt: "desc" }, { id: "desc" }], select: { id: true },
    });
    const invitationId = state.invitationId ?? lastInvitation?.id;
    const correspondence = invitationId ? {
      invitationId, recipient: user.email,
      standing: await chamberDeliveryStanding(invitationId),
      eligible: state.stage !== "DENIED" && enabled && Boolean(invitationSender() && process.env.LOG_SECRET?.trim()) &&
        await chamberInvitationUnexpired(prisma, invitationId, now),
    } : undefined;
    return { ...person, standing, canManage: enabled, invitationId, correspondence };
  }));

  const review = [
    ["First-time orientation", "Review the invitation acknowledgment.", "/admin/chambers/komaas/review/orientation"],
    ["Chamber workspace", "Open Home, Network and Matters.", "/admin/chambers/komaas/review/chamber"],
    ["LOE nomination", "Review the Komaas nomination presentation.", "/admin/chambers/komaas/review/nomination"],
    ["French-Ward LOE workspace", "Review the nomination queue and issuance presentation.", "/french-ward/home?chambersReview=1"],
    ["Recipient Letter of Expression", "Read the declaration and explore all six articles.", "/admin/chambers/komaas/review/recipient"],
  ];
  return <section className={styles.workspace}>
    <header className={styles.heading}>
      <Link href="/admin/chambers">← Chamber portfolio</Link>
      <h1>Komaas Chamber</h1>
      <p>Komaas Group of Companies and French-Ward, Inc.</p>
    </header>
    <nav className={styles.sectionNav} aria-label="Chamber management">
      <a href="#participation">Participation</a><a href="#foundation">Foundation</a><a href="#review">Presentation review</a>
    </nav>
    <section id="participation" className={styles.panel}>
      <h2>Foundational participation</h2>
      <p>Prepare and record access here. Compose correspondence for a recorded invitation, or copy its entrance link.</p>
      <ul className={styles.participants}>
        {participants.map(person => <li key={person.key}>
          <h3>{person.name}</h3>
          <ParticipationControls key={person.standing + (person.invitationId ?? "")} person={person.key}
            standing={person.standing} canManage={person.canManage} />
          {person.correspondence && <InvitationComposer key={person.correspondence.invitationId} person={person.key} {...person.correspondence} />}
        </li>)}
      </ul>
    </section>
    <section id="foundation" className={styles.panel}>
      <h2>Institutional foundation</h2>
      <dl className={styles.document}>
        <div><dt>Governing document</dt><dd>Partnership Agreement</dd></div>
        <div><dt>Agreement reference</dt><dd>{KOMAAS_FOUNDATIONAL.reference}</dd></div>
      </dl>
      <Link className={styles.actionLink} href="/admin/chambers/komaas/review/orientation">Review participation conditions ↗</Link>
    </section>
    <section id="review" className={styles.panel}>
      <h2>Connected presentation review</h2>
      <ul className={styles.reviewGrid}>
        {review.map(([title, detail, href]) => <li key={href}>
          <Link href={href}><strong>{title}</strong><span aria-hidden="true">↗</span><small>{detail}</small></Link>
        </li>)}
      </ul>
    </section>
  </section>;
}
