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
// Resolve the authoritative custody identity without returning invitation credentials.
// This does not grant intake authorization. The caller must already own that boundary.
export async function resolveFrenchWardReceipt(tx:InspectionTx,receiptId:string):Promise<Receipt> {
 requireTransaction(tx);
 const [source]=await tx.$queryRaw<{storageKey:string;sha256:string|null;etag:string|null;byteLength:number;mediaType:string;receivedAt:Date|null;grantId:string;contextOrigin:string;recipientUserId:string|null;issuedByUserId:string;hasCredential:boolean;hasRecipientName:boolean}[]>`
 SELECT f."storageKey",f."sha256",f."etag",f."byteLength",f."mediaType",f."receivedAt",f."grantId",
 g."originKind"::text AS "contextOrigin",g."recipientUserId",g."issuedByUserId",
 (g."credentialHash" IS NOT NULL) AS "hasCredential",(g."recipientName" IS NOT NULL) AS "hasRecipientName"
 FROM "FrenchWardDropFile" f JOIN "FrenchWardDropGrant" g ON g."id"=f."grantId"
 WHERE f."id"=${receiptId} AND f."rejectedAt" IS NULL FOR SHARE OF f,g`;
 if(!source||!source.receivedAt||!source.sha256||!source.etag||
    !source.grantId||source.storageKey!==`french-ward/drop/v1/${source.grantId}/${receiptId}`)throw Error('Authoritative receipt mismatch');
 let origin:Receipt['origin'];
 if(source.contextOrigin==='RECIPIENT_INVITATION'&&source.recipientUserId&&source.hasCredential===true&&source.hasRecipientName===true) {
  origin={kind:'RECIPIENT_GRANT',principalId:source.recipientUserId,grantId:source.grantId};
 }else if(source.contextOrigin==='ADMINISTRATIVE_INTAKE'&&source.issuedByUserId&&source.recipientUserId===null&&source.hasCredential===false&&source.hasRecipientName===false) {
  origin={kind:'ADMINISTRATIVE',principalId:source.issuedByUserId};
 }else throw Error('Authoritative origin mismatch');
 const receipt:Receipt={sourceDomain:'FRENCH_WARD_DROP',receiptId,origin,storageKey:source.storageKey,sha256:source.sha256,etag:source.etag,byteLength:source.byteLength,mediaType:source.mediaType,receivedAt:source.receivedAt};
 validateReceipt(receipt);
 return receipt;
}
export async function registerReceiptInspection(tx:InspectionTx, receipt:Receipt) {
 requireTransaction(tx);
 validateReceipt(receipt);
 assertSameReceipt(receipt,await resolveFrenchWardReceipt(tx,receipt.receiptId));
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

// The existing authorized receipt writer and registration share the caller's transaction.
// No independent DB transaction or scan is started here; any failure rolls back both.
export async function commitReceiptWithInspection(tx:InspectionTx,receiptId:string,commitReceipt:()=>Promise<unknown>){
 requireTransaction(tx);
 await commitReceipt();
 return registerReceiptInspection(tx,await resolveFrenchWardReceipt(tx,receiptId));
}

// Explicit bounded historical enrollment; no automatic admission or grant renewal.
// The caller owns the authorized transaction. An invalid member rolls back the batch.
export async function registerHistoricalFrenchWardReceipts(tx:InspectionTx,receiptIds:readonly string[]){
 requireTransaction(tx);
 if(!Array.isArray(receiptIds)||receiptIds.length<1||receiptIds.length>25||
    !receiptIds.every(id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(id)))throw Error('Invalid historical receipt batch');
 const results:{receiptId:string;inspectionId:string;disposition:Disposition}[]=[];
 for(const receiptId of [...new Set(receiptIds)].sort()){
  const receipt=await resolveFrenchWardReceipt(tx,receiptId);
  results.push({receiptId,...await registerReceiptInspection(tx,receipt)});
 }
 return results;
}
