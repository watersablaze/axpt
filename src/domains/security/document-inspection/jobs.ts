import { randomUUID } from 'node:crypto';
import { receiptFromRow, requireTransaction, type InspectionRow, type InspectionTx } from './registration';
import { assertOutcome, type Outcome } from './outcome';
export const LEASE_SECONDS=600;
export const MAX_ATTEMPTS=3;
// All functions require an authorized server transaction. No public/machine route yet;
// the integration will bind authenticated worker identity, not accept it from request JSON.
export async function claimInspection(tx:InspectionTx,workerId:string){
 requireTransaction(tx);
 if(!/^[a-zA-Z0-9_-]{1,80}$/.test(workerId))throw Error('Invalid worker identity');
 // Fence recovery by row lock; each expired attempt is durably recorded before a new claim.
 const expired=await tx.$queryRaw<InspectionRow[]>`SELECT * FROM "DocumentInspection"
 WHERE "leaseExpiresAt" <= (clock_timestamp() AT TIME ZONE 'UTC')
 ORDER BY "leaseExpiresAt" LIMIT 20 FOR UPDATE SKIP LOCKED`;
 for(const row of expired){
  const eventId=randomUUID();
  await tx.$executeRaw`INSERT INTO "DocumentInspectionEvent" ("id","inspectionId","attempt","leaseId","workerId","disposition","evidence")
    VALUES (${eventId},${row.id},${row.attempt},${row.leaseId},${row.workerId},'SCAN_FAILED',${JSON.stringify({disposition:'SCAN_FAILED',reason:'LEASE_EXPIRED'})}::jsonb)`;
  await tx.$executeRaw`UPDATE "DocumentInspection" SET "disposition"='SCAN_FAILED',"effectiveEventId"=${eventId},
    "leaseId"=NULL,"workerId"=NULL,"leaseExpiresAt"=NULL,"nextAttemptAt"=(clock_timestamp() AT TIME ZONE 'UTC')+(${row.attempt*30} * interval '1 second') WHERE "id"=${row.id}`;
 }
 const [row]=await tx.$queryRaw<InspectionRow[]>`SELECT * FROM "DocumentInspection"
 WHERE "disposition" IN ('PENDING_SCAN','SCAN_FAILED') AND "leaseId" IS NULL AND "attempt"<3
 AND "nextAttemptAt" <= (clock_timestamp() AT TIME ZONE 'UTC')
 ORDER BY "nextAttemptAt","createdAt","id" LIMIT 1 FOR UPDATE SKIP LOCKED`;
 if(!row)return null;
 const leaseId=randomUUID();
 const [claimed]=await tx.$queryRaw<InspectionRow[]>`UPDATE "DocumentInspection"
 SET "disposition"='PENDING_SCAN',"attempt"="attempt"+1,"leaseId"=${leaseId},"workerId"=${workerId},
 "leaseExpiresAt"=(clock_timestamp() AT TIME ZONE 'UTC')+(${LEASE_SECONDS} * interval '1 second')
 WHERE "id"=${row.id} RETURNING *`;
 return {inspectionId:claimed.id,attempt:claimed.attempt,leaseId,workerId,leaseExpiresAt:claimed.leaseExpiresAt!,receipt:receiptFromRow(claimed)};
}
export async function completeInspection(tx:InspectionTx,claim:{inspectionId:string;attempt:number;leaseId:string;workerId:string},outcome:Outcome){
 requireTransaction(tx);
 const [row]=await tx.$queryRaw<InspectionRow[]>`SELECT * FROM "DocumentInspection" WHERE "id"=${claim.inspectionId}
 AND "attempt"=${claim.attempt} AND "leaseId"=${claim.leaseId} AND "workerId"=${claim.workerId}
 AND "leaseExpiresAt">(clock_timestamp() AT TIME ZONE 'UTC') AND "disposition"='PENDING_SCAN' FOR UPDATE`;
 if(!row)throw Error('Stale or unauthorized inspection lease');
 const [{now}]=await tx.$queryRaw<{now:Date}[]>`SELECT (clock_timestamp() AT TIME ZONE 'UTC') AS now`;
 assertOutcome(receiptFromRow(row),outcome,now.getTime());
 // Only bounded, explicitly typed evidence is persisted. Do not store paths, URLs or raw logs.
 const clean={disposition:outcome.disposition,reason:outcome.reason,
   ...(outcome.observed?{observed:{sha256:outcome.observed.sha256,etag:outcome.observed.etag,byteLength:outcome.observed.byteLength,mediaType:outcome.observed.mediaType}}:{}),
   ...(outcome.scanner?{scanner:{engine:outcome.scanner.engine,definitions:{main:outcome.scanner.definitions.main,daily:outcome.scanner.definitions.daily,bytecode:outcome.scanner.definitions.bytecode},definitionVersions:{main:outcome.scanner.definitionVersions.main,daily:outcome.scanner.definitionVersions.daily,bytecode:outcome.scanner.definitionVersions.bytecode},dailyBuiltAt:outcome.scanner.dailyBuiltAt,signatureVerified:outcome.scanner.signatureVerified,policy:outcome.scanner.policy}}:{})};
 const eventId=randomUUID();
 await tx.$executeRaw`INSERT INTO "DocumentInspectionEvent" ("id","inspectionId","attempt","leaseId","workerId","disposition","evidence")
 VALUES (${eventId},${row.id},${row.attempt},${row.leaseId},${row.workerId},${outcome.disposition}::"DocumentInspectionDisposition",${JSON.stringify(clean)}::jsonb)`;
 const changed=await tx.$executeRaw`UPDATE "DocumentInspection" SET "disposition"=${outcome.disposition}::"DocumentInspectionDisposition",
 "effectiveEventId"=${eventId},"leaseId"=NULL,"workerId"=NULL,"leaseExpiresAt"=NULL,
 "nextAttemptAt"=(clock_timestamp() AT TIME ZONE 'UTC')+(${row.attempt*30}*interval '1 second')
 WHERE "id"=${row.id} AND "attempt"=${claim.attempt} AND "leaseId"=${claim.leaseId} AND "workerId"=${claim.workerId}
 AND "leaseExpiresAt">(clock_timestamp() AT TIME ZONE 'UTC')`;
 if(changed!==1)throw Error('Inspection lease expired before completion');
 return {eventId,disposition:outcome.disposition};
}
