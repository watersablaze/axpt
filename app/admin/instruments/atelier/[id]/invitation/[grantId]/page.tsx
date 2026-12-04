import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prepareInvitation } from "@/domains/instruments/atelier/access";
import { atelierRegister } from "@/domains/instruments/atelier/paths";
import { requireAtelierOperator } from "../../../operator";
import styles from "../../../atelier.module.css";
import { send } from "../../actions";
import InvitationComposer from "./InvitationComposer";

export default async function InvitationPage({ params }: { params: Promise<{ id: string; grantId: string }> }) {
  await requireAtelierOperator();
  const { id, grantId } = await params;
  const invitation = await prepareInvitation(id, grantId).catch(() => null);
  if (!invitation) notFound();

  return (
    <main className={styles.workspace}>
      <Link href={atelierRegister + "/" + id}>Instrument Workspace</Link>
      <h1>Prepare invitation</h1>
      <p>{invitation.edition.title} · {invitation.edition.reference} · Edition {String(invitation.edition.number).padStart(2, "0")}</p>
      <InvitationComposer
        defaultDraft={invitation.draft}
        edition={invitation.edition}
        from={invitation.from}
        recipient={invitation.grant.recipientEmail}
        dispatchAction={send.bind(null, id, grantId, randomUUID())}
      />
    </main>
  );
}
