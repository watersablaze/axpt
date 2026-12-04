/** The production release decision is explicit and fails closed on every other value. */
export function isLoeRuntimeEnabled(): boolean {
  return process.env.NODE_ENV === "production" && process.env.FW_LOE_OPERATIONAL_CONVERGENCE_ENABLED === "true";
}

export function assertLoeRuntimeEnabled(): void {
  if (!isLoeRuntimeEnabled()) throw new Error("LOE_RUNTIME_NOT_AUTHORIZED");
}

function assertLoeTransactionPreparationAllowed(): void {
  assertLoeRuntimeEnabled();
}

import type { PrismaClient } from "@prisma/client";
import type { Prisma } from "@axpt/source-authority-join";

/** Proposed row-lock order; no claim of predicate or cross-writer coverage. */
export const LOE_LOCK_ORDER = ["User", "Session", "InstitutionalInstrument", "InstrumentVersion", "InstrumentParty", "InstrumentAuthority", "InstrumentEvidence", "InstrumentDelegationAcceptance", "InstitutionalCoordinationBinding", "InstitutionalCoordinationMember", "FrenchWardGoverningOfficer", "FrenchWardLoeNomination", "FrenchWardLoeInvitation", "InstitutionalAccessRequest", "InstitutionalAccessGrant", "FrenchWardLoeSubmission"] as const;
export type LoeLockTarget = Readonly<{table: typeof LOE_LOCK_ORDER[number]; id:string}>;
/** Pure planner. Callers must derive targets from authoritative server records. */
export function planLoeRowLocks(targets: readonly LoeLockTarget[]): LoeLockTarget[] {
  if (!Array.isArray(targets) || !targets.length) throw new Error("LOE_LOCK_TARGETS_REQUIRED");
  const result = new Map<string,LoeLockTarget>();
  for (const t of targets) {
    if (!LOE_LOCK_ORDER.includes(t.table) || typeof t.id !== "string" || !t.id || t.id.trim() !== t.id || /[\u0000-\u001f\u007f]/.test(t.id)) throw new Error("LOE_LOCK_TARGET_INVALID");
    result.set(t.table+":"+t.id,{table:t.table,id:t.id});
  }
  return [...result.values()].sort((a,b)=>LOE_LOCK_ORDER.indexOf(a.table)-LOE_LOCK_ORDER.indexOf(b.table)||(a.id<b.id?-1:a.id>b.id?1:0));
}

/** Deliberately unconnected scaffold. No caller-supplied eligibility decision,
 * callback, or lock plan is accepted at a live ingress. Static SQL identifiers
 * originate solely from the fixed table list above; IDs remain parameters. */
export async function acquireLoeRowLocksInTransaction(tx: Prisma.TransactionClient, targets: readonly LoeLockTarget[]): Promise<void> {
  assertLoeTransactionPreparationAllowed();
  for (const target of planLoeRowLocks(targets)) {
    const rows = await tx.$queryRawUnsafe<Array<{id:string}>>(`SELECT "id" FROM "${target.table}" WHERE "id" = $1 FOR UPDATE`,target.id);
    if (rows.length!==1 || rows[0].id!==target.id) throw new Error("LOE_LOCK_ROW_MISSING");
  }
}

/** Transaction boundary preparation only. Must not be connected until concrete
 * per-operation locked revalidation, predicate protection and receipts qualify.
 * Awaiting the outer transaction, rather than the callback, gates the result. */
export async function runLoeOwnedTransaction<T>(client: PrismaClient, execute: (tx: Prisma.TransactionClient)=>Promise<T>): Promise<T> {
  assertLoeTransactionPreparationAllowed();
  return await client.$transaction(async (tx: Prisma.TransactionClient)=>execute(tx), {isolationLevel:"Serializable"});
}
