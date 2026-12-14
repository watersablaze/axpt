import { isAdmin } from "@/domains/auth/isAdmin";
import { loadPrincipalUserWithClient } from "@/domains/auth/loadPrincipalUserWithClient";
import { PERMISSIONS } from "@/domains/auth/permissions";
import type { Principal } from "@/domains/auth/types";
import { atelierPrisma } from "@/domains/instruments/atelier/db";
import type { Prisma } from "@axpt/source-authority-join";
import { loadCurrentFrenchWardGoverningStandingWithClient } from "./governance/loadCurrentFrenchWardGoverningStandingWithClient";

type Client = Prisma.TransactionClient;
type Action = "ISSUE_PROFILE_ED04" | "WITHDRAW_TOV_REV04";
const presidentUserId = "cmupfj29f0000l404b9w2i64v";

export async function requirePublicationExecutor(tx: Client, userId: string) {
  const principal = await loadPrincipalUserWithClient(tx, userId);
  const roles = principal?.userRoles.map(item => item.role.key);
  const permissions = principal?.userRoles.flatMap(item => item.role.rolePermissions.map(part => part.permission.key));
  if (!isAdmin({ roles, permissions }) || !permissions?.includes(PERMISSIONS.INSTITUTIONAL_ACCESS_MANAGE)) {
    throw new Error("Publication executor authority required");
  }
}

async function requirePresident(tx: Client, userId: string) {
  const standing = await loadCurrentFrenchWardGoverningStandingWithClient({ client: tx, userId });
  if (userId !== presidentUserId || standing?.reference !== "FW-GOV-002" ||
      !standing.active || standing.recognizedAt > new Date()) throw new Error("Current presidential standing required");
}

function validDigest(value: string) { return /^[0-9a-f]{64}$/.test(value); }

export async function recordPublicationDecision(actor: Pick<Principal, "userId">, input: {
  action: Action; target: string; digest: string; evidenceReference: string; evidenceDigest: string; reason: string;
}) {
  if (!validDigest(input.digest) || !validDigest(input.evidenceDigest) || !input.target ||
      input.evidenceReference.length < 1 || input.evidenceReference.length > 191 ||
      input.reason.length < 1 || input.reason.length > 500) throw new Error("Exact decision evidence required");
  const id = "fw-publication-decision:" + input.action + ":" + input.target;
  return atelierPrisma.$transaction(async tx => {
    await requirePresident(tx, actor.userId);
    const payload = { ...input, decisionByUserId: actor.userId, governingReference: "FW-GOV-002" };
    await tx.domainEvent.create({ data: {
      id, streamType: "FrenchWardPublicationDecision", streamId: input.target,
      eventType: input.action, payload,
    } });
  }, { isolationLevel: "Serializable" });
}

export async function requirePublicationDecision(tx: Client, action: Action, target: string, digest: string) {
  const id = "fw-publication-decision:" + action + ":" + target;
  const event = await tx.domainEvent.findUnique({ where: { id } });
  const payload = event?.payload as Record<string, unknown> | undefined;
  if (event?.streamType !== "FrenchWardPublicationDecision" || event.eventType !== action ||
      event.streamId !== target || !payload || payload.action !== action || payload.target !== target ||
      payload.digest !== digest || payload.decisionByUserId !== presidentUserId || payload.governingReference !== "FW-GOV-002" ||
      typeof payload.evidenceReference !== "string" || !payload.evidenceReference ||
      typeof payload.evidenceDigest !== "string" || !validDigest(payload.evidenceDigest) ||
      typeof payload.reason !== "string" || !payload.reason) throw new Error("Exact authenticated decision required");
  await requirePresident(tx, presidentUserId);
  return { id, decisionByUserId: presidentUserId, evidenceReference: payload.evidenceReference,
    evidenceDigest: payload.evidenceDigest, reason: payload.reason };
}
