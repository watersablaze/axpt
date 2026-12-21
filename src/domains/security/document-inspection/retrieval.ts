import { assertSameReceipt, type Receipt } from './contract';
import { receiptFromRow,type InspectionRow,type InspectionTx } from './registration';
import { qualifiesStoredPass,type Outcome } from './outcome';
// Call only after the existing requester authorization. This is a security eligibility
// check, NOT a download handler. The final route must bind the exact fetched object
// version and hash before releasing bytes if provider immutability is not established.
export async function inspectionAllowsRetrieval(tx:InspectionTx,receipt:Receipt):Promise<boolean>{
 const [row]=await tx.$queryRaw<(InspectionRow & {evidence:Outcome; eventDisposition:string; eventAt:Date;eventAttempt:number})[]>`
 SELECT i.*, e."evidence",e."disposition" AS "eventDisposition",e."createdAt" AS "eventAt",e."attempt" AS "eventAttempt"
 FROM "DocumentInspection" i JOIN "DocumentInspectionEvent" e ON e."inspectionId"=i."id" AND e."id"=i."effectiveEventId"
 WHERE i."sourceDomain"=${receipt.sourceDomain} AND i."receiptId"=${receipt.receiptId}`;
 if(!row||row.disposition!=='SCAN_PASSED'||row.eventDisposition!=='SCAN_PASSED'||row.leaseId!==null||row.eventAttempt!==row.attempt)return false;
 try{assertSameReceipt(receipt,receiptFromRow(row));return qualifiesStoredPass(receipt,row.evidence,row.eventAt);}catch{return false;}
}
