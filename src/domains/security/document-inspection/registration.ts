import { randomUUID } from 'node:crypto';
import { assertSameReceipt, validateReceipt, type Receipt, type Disposition } from './contract';

// Structural subset of Prisma.TransactionClient. The caller owns the transaction;
// never pass a top-level PrismaClient or use a separate transaction for registration.
export interface InspectionTx {
  $queryRaw<T=unknown>(query:TemplateStringsArray,...values:unknown[]):Promise<T>;
  $executeRaw(query:TemplateStringsArray,...values:unknown[]):Promise<number>;
}
export function requireTransaction(tx:InspectionTx){ if(typeof (tx as InspectionTx & {$transaction?:unknown}).$transaction==="function")throw Error("Interactive transaction required"); }
export type InspectionRow = {
 id:string; sourceDomain:Receipt['sourceDomain']; receiptId:string; originKind:Receipt['origin']['kind'];
 principalId:string; grantId:string|null; storageKey:string; sha256:string; etag:string; byteLength:number;
 mediaType:string; receivedAt:Date; disposition:Disposition; attempt:number; leaseId:string|null;
 workerId:string|null; leaseExpiresAt:Date|null; effectiveEventId:string|null;
};
export function receiptFromRow(r:InspectionRow):Receipt {
 if(r.originKind==='RECIPIENT_GRANT' && !r.grantId) throw Error('Missing registered grant');
 if(r.originKind==='ADMINISTRATIVE' && r.grantId!==null) throw Error('Unexpected registered grant');
 return {sourceDomain:r.sourceDomain,receiptId:r.receiptId,origin:r.originKind==='RECIPIENT_GRANT'?
  {kind:'RECIPIENT_GRANT',principalId:r.principalId,grantId:r.grantId!}:
  {kind:r.originKind,principalId:r.principalId},storageKey:r.storageKey,sha256:r.sha256,etag:r.etag,
  byteLength:r.byteLength,mediaType:r.mediaType,receivedAt:r.receivedAt};
}
export async function registerReceiptInspection(tx:InspectionTx, receipt:Receipt) {
 requireTransaction(tx);
 validateReceipt(receipt);
 // Verify the authoritative receipt in the same transaction. DOC-UX supplies
 // the actual admin origin from its locked source attribution; the integration
 // must independently bind that attribution to the receipt (no pseudo-grant).
 const [source]=await tx.$queryRaw<{storageKey:string;sha256:string|null;etag:string|null;byteLength:number;mediaType:string;receivedAt:Date|null;grantId:string|null;recipientUserId:string|null}[]>`
 SELECT f."storageKey",f."sha256",f."etag",f."byteLength",f."mediaType",f."receivedAt",f."grantId",g."recipientUserId"
 FROM "FrenchWardDropFile" f LEFT JOIN "FrenchWardDropGrant" g ON g."id"=f."grantId"
 WHERE f."id"=${receipt.receiptId} FOR SHARE OF f`;
 if(!source||!source.receivedAt||source.receivedAt.getTime()!==receipt.receivedAt.getTime()||
    source.storageKey!==receipt.storageKey||source.sha256!==receipt.sha256||source.etag!==receipt.etag||
    source.byteLength!==receipt.byteLength||source.mediaType!==receipt.mediaType)throw Error('Authoritative receipt mismatch');
 if(receipt.origin.kind==='RECIPIENT_GRANT' ? source.grantId!==receipt.origin.grantId||source.recipientUserId!==receipt.origin.principalId : source.grantId!==null)throw Error('Authoritative origin mismatch');
 // Receipt fields are resolved by the authorized custody caller from its own locked row.
 // Conflict is intentionally non-mutating: never reset a prior disposition.
 await tx.$executeRaw`INSERT INTO "DocumentInspection"
 ("id","sourceDomain","receiptId","originKind","principalId","grantId","storageKey","sha256","etag","byteLength","mediaType","receivedAt")
 VALUES (${randomUUID()},${receipt.sourceDomain},${receipt.receiptId},${receipt.origin.kind},${receipt.origin.principalId},${receipt.origin.kind==='RECIPIENT_GRANT'?receipt.origin.grantId:null},${receipt.storageKey},${receipt.sha256},${receipt.etag},${receipt.byteLength},${receipt.mediaType},(${receipt.receivedAt.toISOString()}::timestamptz AT TIME ZONE 'UTC'))
 ON CONFLICT ("sourceDomain","receiptId") DO NOTHING`;
 const [row]=await tx.$queryRaw<InspectionRow[]>`SELECT * FROM "DocumentInspection"
 WHERE "sourceDomain"=${receipt.sourceDomain} AND "receiptId"=${receipt.receiptId} FOR UPDATE`;
 if(!row)throw Error('Inspection registration unavailable');
 assertSameReceipt(receipt,receiptFromRow(row));
 return {inspectionId:row.id,disposition:row.disposition};
}
