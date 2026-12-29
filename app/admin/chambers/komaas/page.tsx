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
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { PERMISSIONS } from "@/domains/auth/permissions";
import { recipientEntranceTransportReady } from "@/domains/auth/recipientEntrance/correspondenceAdapter";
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
  const principal = await getPrincipal();
  const personalDispatchReady = enabled &&
    process.env.KOMAAS_PERSONAL_RECIPIENT_ENTRANCE_ENABLED === "true" &&
    principal?.permissions.includes(PERMISSIONS.SYSTEM_MANAGE_AUTH) === true &&
    recipientEntranceTransportReady();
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
    const correspondence = person.key !== "komana" && invitationId ? {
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
      <h1>Komaas Administration</h1>
      <p>Komaas Group of Companies and French-Ward, Inc.</p>
      <p>Institutional coordination and participation</p>
    </header>
    <nav className={styles.sectionNav} aria-label="Chamber management">
      <a href="#participation">Foundational Participation</a>
      <a href="#reception">Institutional Reception</a>
      <a href="#invitations">Private Invitations</a>
      <a href="#foundation">Foundation</a>
      <a href="#review">Presentation Review</a>
    </nav>
    <section id="participation" className={styles.panel}>
      <h2>Foundational participation</h2>
      <p>Established personal participation under the governing institutional foundation.</p>
      <p>Invitation standing is distinct from institutional standing. Preparation, recording and correspondence are separate administrative activities.</p>
      <ul className={styles.participants}>
        {participants.map(person => <li key={person.key}>
          <h3>{person.name}</h3>
          <ParticipationControls key={person.standing + (person.invitationId ?? "")} person={person.key}
            standing={person.standing} canManage={person.canManage}
            personalDispatchAvailable={person.key === "komana" && personalDispatchReady} />
          {person.key !== "komana" && person.correspondence && <InvitationComposer key={person.correspondence.invitationId} person={person.key} {...person.correspondence} />}
        </li>)}
      </ul>
    </section>
    <section id="reception" className={styles.panel}>
      <h2>Institutional Reception</h2>
      <p>Reception of institutional representatives through applicable nomination, foundational orientation, Expression and institutional review.</p>
      <p>Continuing institutional participation and commercial qualification remain distinct from invitation issuance.</p>
      <p>Representative reception integration is pending. This section does not represent a live onboarding register.</p>
    </section>
    <section id="invitations" className={styles.panel}>
      <h2>Private Invitations</h2>
      <p>Personal invitation preparation and correspondence are presently administered through Foundational Participation.</p>
      <p>Personal entrance uses a private, expiring link. Foundational recording and correspondence remain separate, and dispatch depends on the configured availability and current administrative authority.</p>
      <a className={styles.actionLink} href="#participation">Review personal participation</a>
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
