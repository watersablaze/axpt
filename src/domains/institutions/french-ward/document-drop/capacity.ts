// Pending storage admission, not clearance or ordinary retrieval.
// Every reservation and invitation issuance participates in one transaction-scoped lock.
// PostgreSQL READ COMMITTED allows the aggregate statement after lock acquisition
// to see the preceding allocator's committed reservation.
import type { Prisma } from "@axpt/source-authority-join";
import type { CapacityDecision } from "./diagnostic-contract";
import { institutionReferencePattern, type ReceptionScope } from "./contract";

const keys=["AXPT_DROP_INSTITUTION_PENDING_BYTES","AXPT_DROP_INSTITUTION_PENDING_OBJECTS",
  "AXPT_DROP_AGGREGATE_PENDING_BYTES","AXPT_DROP_AGGREGATE_PENDING_OBJECTS","AXPT_DROP_MAX_BACKLOG_AGE_MS"] as const;
type Limits={institutionBytes:bigint;institutionObjects:bigint;aggregateBytes:bigint;aggregateObjects:bigint;ageMs:number};
export function receptionCapacityConfig(env:Record<string,string|undefined>=process.env):Limits|null {
  const vals=keys.map(k=>env[k]);
  if(vals.some(v=>typeof v!=="string"||!/^[1-9][0-9]{0,15}$/.test(v)))return null;
  const numbers=vals.map(Number);
  if(numbers.some(n=>!Number.isSafeInteger(n)||n<=0)||numbers[0]>numbers[2]||numbers[1]>numbers[3])return null;
  return {institutionBytes:BigInt(numbers[0]),institutionObjects:BigInt(numbers[1]),aggregateBytes:BigInt(numbers[2]),aggregateObjects:BigInt(numbers[3]),ageMs:numbers[4]};
}
type Pending={bytes:bigint;objects:bigint;oldest:Date|null;institutionBytes:bigint;institutionObjects:bigint;institutionOldest:Date|null;frenchWardOldest:Date|null;frenchWardRecipientOldest:Date|null;now:Date};

export async function lockReceptionCapacity(tx:Prisma.TransactionClient) {
  if(typeof (tx as Prisma.TransactionClient & {$transaction?:unknown}).$transaction==="function")throw Error("Interactive reception transaction required");
  const [row]=await tx.$queryRaw<{isolation:string}[]>`SELECT current_setting('transaction_isolation') AS isolation`;
  if(row?.isolation!=="read committed")throw Error("Reception requires read committed");
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('axpt:document-drop:pending-capacity:v1',0)) IS NULL AS locked`;
}

// A receipt is removed from pending accounting only when the authoritative
// inspection service has recorded a matching terminal pass and effective event.
// This is accounting only, not a substitute for SEC-DOC's retrieval predicate.
// Missing, expired, rejected, unscanned and failed objects remain charged.
export async function pendingReception(tx:Prisma.TransactionClient,reference:string|null,recipientUserId:string|null=null) {
  const [row]=await tx.$queryRaw<Pending[]>`
    WITH pending AS (
      SELECT f."byteLength",f."reservedAt",g."receptionScope",
        g."originKind",g."recipientUserId",
        (g."receptionScope"='AXPT_INSTITUTIONAL' AND g."institutionReference"=${reference}::text) AS own
      FROM "FrenchWardDropFile" f JOIN "FrenchWardDropGrant" g ON g.id=f."grantId"
      WHERE NOT EXISTS (
        SELECT 1 FROM "DocumentInspection" i JOIN "DocumentInspectionEvent" e
          ON e."inspectionId"=i.id AND e.id=i."effectiveEventId"
        WHERE i."sourceDomain"='FRENCH_WARD_DROP' AND i."receiptId"=f.id
          AND f."receivedAt" IS NOT NULL AND f."rejectedAt" IS NULL
          AND i."storageKey"=f."storageKey" AND i.sha256=f.sha256 AND i.etag=f.etag
          AND i."byteLength"=f."byteLength" AND i."mediaType"=f."mediaType" AND i."receivedAt"=f."receivedAt"
          AND ((g."originKind"='RECIPIENT_INVITATION' AND i."originKind"='RECIPIENT_GRANT'
                AND i."grantId"=g.id AND i."principalId"=g."recipientUserId")
            OR (g."originKind"='ADMINISTRATIVE_INTAKE' AND i."originKind"='ADMINISTRATIVE'
                AND i."grantId" IS NULL AND i."principalId"=g."issuedByUserId"))
          AND i."disposition"='SCAN_PASSED' AND i."leaseId" IS NULL
          AND e."disposition"='SCAN_PASSED' AND e.attempt=i.attempt
          AND e.evidence->>'disposition'='SCAN_PASSED' AND e.evidence->>'reason'='COMPLETE_SCAN'
          AND e.evidence->'observed'->>'sha256'=f.sha256 AND e.evidence->'observed'->>'etag'=f.etag
          AND e.evidence->'observed'->>'byteLength'=f."byteLength"::text AND e.evidence->'observed'->>'mediaType'=f."mediaType"
      )
    )
    SELECT COALESCE(sum("byteLength"),0)::bigint AS bytes,count(*)::bigint AS objects,min("reservedAt") AS oldest,
      COALESCE(sum("byteLength") FILTER (WHERE own),0)::bigint AS "institutionBytes",
      (count(*) FILTER (WHERE own))::bigint AS "institutionObjects",min("reservedAt") FILTER (WHERE own) AS "institutionOldest",
      min("reservedAt") FILTER (WHERE "receptionScope"='FRENCH_WARD') AS "frenchWardOldest",
      min("reservedAt") FILTER (
        WHERE "receptionScope"='FRENCH_WARD'
          AND "originKind"='RECIPIENT_INVITATION'
          AND "recipientUserId"=${recipientUserId}::text
      ) AS "frenchWardRecipientOldest",
      (clock_timestamp() AT TIME ZONE 'UTC') AS now FROM pending`;
  if(!row)throw Error("Reception accounting unavailable");
  return row;
}

// Existing French-Ward operations retain legacy availability when restricted
// institutional parameters are absent. When configured, the shared ceiling
// applies to both scopes; institutional ceilings apply only to that institution.
export async function receptionCapacityDecision(tx:Prisma.TransactionClient,scope:ReceptionScope,reference:string|null,additionalBytes=0,additionalObjects=0,recipientUserId:string|null=null):Promise<CapacityDecision> {
  await lockReceptionCapacity(tx);
  const limits=receptionCapacityConfig();
  if(!limits)return scope==="FRENCH_WARD"?"ALLOWED":"CAPACITY_STATE_UNAVAILABLE";
  if(scope==="AXPT_INSTITUTIONAL"&&(!reference||!institutionReferencePattern.test(reference)))return "CAPACITY_STATE_UNAVAILABLE";
  if(scope==="FRENCH_WARD"&&
     (typeof recipientUserId!=="string"||!recipientUserId.trim()))
    return "CAPACITY_STATE_UNAVAILABLE";
  const p=await pendingReception(tx,reference,recipientUserId);
  const b=BigInt(additionalBytes),n=BigInt(additionalObjects);
  const stale=(d:Date|null)=>d!==null&&p.now.getTime()-d.getTime()>=limits.ageMs;
  if(p.bytes>=limits.aggregateBytes||p.objects>=limits.aggregateObjects||
     p.bytes+b>limits.aggregateBytes||p.objects+n>limits.aggregateObjects)return "AGGREGATE_CAPACITY_EXHAUSTED";
  // French-Ward age follows the durable recipient across all originating
  // grants, including expired and revoked invitations. Institutional age
  // remains institution-local; numerical accounting remains shared.
  if(scope==="FRENCH_WARD")return stale(p.frenchWardRecipientOldest)?"BACKLOG_AGE_SUSPENDED":"ALLOWED";
  if(stale(p.institutionOldest))return "BACKLOG_AGE_SUSPENDED";
  if(p.institutionBytes>=limits.institutionBytes||p.institutionObjects>=limits.institutionObjects||
     p.institutionBytes+b>limits.institutionBytes||p.institutionObjects+n>limits.institutionObjects)return "INSTITUTION_CAPACITY_EXHAUSTED";
  return "ALLOWED";
}
// Retain the existing Boolean API for callers outside the diagnostic boundary.
export async function receptionCapacityAllows(tx:Prisma.TransactionClient,scope:ReceptionScope,reference:string|null,additionalBytes=0,additionalObjects=0,recipientUserId:string|null=null) {
  return await receptionCapacityDecision(tx,scope,reference,additionalBytes,additionalObjects,recipientUserId)==="ALLOWED";
}
