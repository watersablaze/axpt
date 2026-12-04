"use server";

import { redirect } from "next/navigation";
import { atelierPrisma as prisma } from "@/domains/instruments/atelier/db";
import { issueEdition, admitEdition } from "@/domains/instruments/atelier/commands";
import { grantReviewer, renewReviewer, revokeReviewer, sendInvitation, type DispatchStage } from "@/domains/instruments/atelier/access";
import { atelierRegister } from "@/domains/instruments/atelier/paths";
import { maxDocumentBytes } from "@/domains/instruments/atelier/document";
import { field, requireAtelierOperator } from "../operator";

const workspace = (id: string) => atelierRegister + "/" + id;

export async function admit(id: string, form: FormData) {
  const actor = await requireAtelierOperator();
  const pdf = form.get("pdf");
  try {
    if (!(pdf instanceof File) || pdf.size > maxDocumentBytes) throw new Error("PDF required");
    await admitEdition(prisma, id, actor.userId, await pdf.arrayBuffer());
  } catch {
    redirect(workspace(id) + "/preview?status=admit");
  }
  redirect(workspace(id) + "/preview?status=admitted");
}

export async function issue(id: string, form: FormData) {
  const actor = await requireAtelierOperator();
  try {
    await issueEdition(prisma, id, actor.userId, field(form, "basis"));
  } catch {
    redirect(workspace(id) + "?status=issue");
  }
  redirect(workspace(id) + "?status=issued");
}

export async function grant(id: string, form: FormData) {
  const actor = await requireAtelierOperator();
  try {
    await grantReviewer(id, actor, {
      name: field(form, "name"), email: field(form, "email").toLowerCase(),
      institution: field(form, "institution"), days: Number(field(form, "days")),
    });
  } catch {
    redirect(workspace(id) + "?status=grant");
  }
  redirect(workspace(id) + "?status=granted");
}

export async function revoke(id: string, grantId: string, form: FormData) {
  const actor = await requireAtelierOperator();
  try {
    await revokeReviewer(id, grantId, actor, field(form, "reason"));
  } catch {
    redirect(workspace(id) + "?status=revoke");
  }
  redirect(workspace(id) + "?status=revoked");
}

export async function renew(id: string, grantId: string, form: FormData) {
  const actor = await requireAtelierOperator();
  try {
    await renewReviewer(id, grantId, actor, Number(field(form, "days")));
  } catch {
    redirect(workspace(id) + "?status=renew");
  }
  redirect(workspace(id) + "?status=renewed");
}

export async function send(id: string, grantId: string, deliveryKey: string, form: FormData) {
  const actor = await requireAtelierOperator();
  let status: string;
  let stage: DispatchStage = "confirmation";
  try {
    if (field(form, "confirmed") !== "yes") throw new Error("Dispatch confirmation required");
    status = (await sendInvitation(id, grantId, actor, deliveryKey, {
      subject: field(form, "subject"), salutation: field(form, "salutation"), message: field(form, "message"),
      closing: field(form, "closing"), signature: field(form, "signature"),
    }, value => { stage = value; })).status;
  } catch {
    process.stderr.write("[atelier-dispatch] failed stage=" + stage + "\n");
    status = "send-" + stage;
  }
  redirect(workspace(id) + "?status=" + encodeURIComponent(status));
}
