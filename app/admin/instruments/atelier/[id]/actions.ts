"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { atelierPrisma as prisma } from "@/domains/instruments/atelier/db";
import { issueEdition, admitEdition } from "@/domains/instruments/atelier/commands";
import { grantReviewer, renewReviewer, revokeReviewer, sendInvitation, type DispatchStage } from "@/domains/instruments/atelier/access";
import { atelierWorkspace } from "@/domains/instruments/atelier/paths";
import { maxDocumentBytes } from "@/domains/instruments/atelier/document";
import { field, requireAtelierOperator } from "../operator";

import { prepareSubsequentEdition, saveNativeDraft } from "@/domains/instruments/atelier/nativeCommands";

export async function admit(id: string, number: number, form: FormData) {
  const actor = await requireAtelierOperator();
  const pdf = form.get("pdf");
  try {
    if (!(pdf instanceof File) || pdf.size > maxDocumentBytes) throw new Error("PDF required");
    await admitEdition(prisma, id, number, actor.userId, await pdf.arrayBuffer());
  } catch {
    redirect(atelierWorkspace(id, number, "/preview", "admit"));
  }
  redirect(atelierWorkspace(id, number, "/preview", "admitted"));
}

export async function issue(id: string, number: number, form: FormData) {
  const actor = await requireAtelierOperator();
  try {
    await issueEdition(prisma, id, number, actor.userId, field(form, "basis"), field(form, "digest"), Number(field(form, "revision")), field(form, "documentHash"), field(form, "artifactDigest"));
  } catch {
    redirect(atelierWorkspace(id, number, "", "issue"));
  }
  redirect(atelierWorkspace(id, number, "", "issued"));
}

export async function grant(id: string, number: number, form: FormData) {
  const actor = await requireAtelierOperator();
  try {
    await grantReviewer(id, number, actor, {
      name: field(form, "name"), email: field(form, "email").toLowerCase(),
      institution: field(form, "institution"), days: Number(field(form, "days")),
    });
  } catch {
    redirect(atelierWorkspace(id, number, "", "grant"));
  }
  redirect(atelierWorkspace(id, number, "", "granted"));
}

export async function revoke(id: string, number: number, grantId: string, form: FormData) {
  const actor = await requireAtelierOperator();
  try {
    await revokeReviewer(id, number, grantId, actor, field(form, "reason"));
  } catch {
    redirect(atelierWorkspace(id, number, "", "revoke"));
  }
  redirect(atelierWorkspace(id, number, "", "revoked"));
}

export async function renew(id: string, number: number, grantId: string, form: FormData) {
  const actor = await requireAtelierOperator();
  try {
    await renewReviewer(id, number, grantId, actor, Number(field(form, "days")));
  } catch {
    redirect(atelierWorkspace(id, number, "", "renew"));
  }
  redirect(atelierWorkspace(id, number, "", "renewed"));
}

export async function send(id: string, number: number, grantId: string, deliveryKey: string, form: FormData) {
  const actor = await requireAtelierOperator();
  let status: string;
  let stage: DispatchStage = "confirmation";
  try {
    if (field(form, "confirmed") !== "yes") throw new Error("Dispatch confirmation required");
    status = (await sendInvitation(id, number, grantId, actor, deliveryKey, {
      subject: field(form, "subject"), salutation: field(form, "salutation"), message: field(form, "message"),
      closing: field(form, "closing"), signature: field(form, "signature"),
    }, value => { stage = value; })).status;
  } catch {
    process.stderr.write("[atelier-dispatch] failed stage=" + stage + "\n");
    status = "send-" + stage;
  }
  redirect(atelierWorkspace(id, number, "", status));
}


export async function saveComposition(id: string, number: number, form: FormData) {
  await requireAtelierOperator();
  try {
    await saveNativeDraft(prisma, id, number, Number(field(form, "revision")), field(form, "mode"),
      field(form, "profile"), field(form, "blocks"));
  } catch {
    redirect(atelierWorkspace(id, number, "/compose", "composition-error"));
  }
  redirect(atelierWorkspace(id, number, "/compose", "composition-saved"));
}


export async function prepareEdition(id: string, sourceNumber: number) {
  const actor = await requireAtelierOperator();
  let draftNumber: number;
  try {
    draftNumber = await prepareSubsequentEdition(prisma, id, sourceNumber, actor.userId, randomUUID());
  } catch {
    redirect(atelierWorkspace(id, sourceNumber, "", "edition-draft-error"));
  }
  redirect(atelierWorkspace(id, draftNumber, "", "edition-draft-ready"));
}
