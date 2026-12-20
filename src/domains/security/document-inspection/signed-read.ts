import "server-only";
import { issueSignedToken,presignUrl } from '@vercel/blob';
import { type InspectionTx,receiptFromRow,type InspectionRow } from './registration';
// Server-held credential only. No browser-facing URL or generic storage signing endpoint.
// Claim must already be committed. The caller checks authenticated machine standing and
// derives workerId, rather than trusting a request field; no endpoint is mounted in 01B.
export async function authorizeInspectionRead(tx:InspectionTx,claim:{inspectionId:string;attempt:number;leaseId:string;workerId:string}){
 const [row]=await tx.$queryRaw<InspectionRow[]>`SELECT * FROM "DocumentInspection" WHERE "id"=${claim.inspectionId}
 AND "attempt"=${claim.attempt} AND "leaseId"=${claim.leaseId} AND "workerId"=${claim.workerId}
 AND "disposition"='PENDING_SCAN' AND "leaseExpiresAt"> (clock_timestamp() AT TIME ZONE 'UTC')`;
 if(!row||!row.leaseExpiresAt)throw Error('Read authorization unavailable');
 return {receipt:receiptFromRow(row),leaseExpiresAt:row.leaseExpiresAt};
}
// Mint outside the database transaction. A signed GET is a short-duration bearer,
// not immediately revocable; fencing prevents an expired claimant from committing results.
export async function mintInspectionRead(authorized:Awaited<ReturnType<typeof authorizeInspectionRead>>){
 const pathname=authorized.receipt.storageKey;
 if(!pathname||pathname==='*'||pathname.split('/').some(p=>!p||p==='.'||p==='..'||p.includes('*')))throw Error('Invalid pathname');
 const validUntil=Math.min(Date.now()+120_000,authorized.leaseExpiresAt.getTime()-15_000);
 if(validUntil<=Date.now())throw Error('Read authorization expired');
 const token=await issueSignedToken({pathname,operations:['get'],validUntil,abortSignal:AbortSignal.timeout(10_000)});
 const {presignedUrl}=await presignUrl(token,{pathname,operation:'get',access:'private',validUntil,useCache:false});
 return {presignedUrl,validUntil};
}
