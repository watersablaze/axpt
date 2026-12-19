export type IntakeOrigin = {kind:'RECIPIENT_GRANT'; principalId:string; grantId:string} | {kind:'ADMINISTRATIVE'; principalId:string};
export type Receipt = Readonly<{sourceDomain:'FRENCH_WARD_DROP'; receiptId:string; origin:IntakeOrigin; storageKey:string; sha256:string; etag:string; byteLength:number; mediaType:string; receivedAt:Date}>;
export type Disposition = 'PENDING_SCAN'|'SCAN_PASSED'|'THREAT_DETECTED'|'UNSCANNABLE'|'SCAN_FAILED'|'INTEGRITY_FAILED';
export function validateReceipt(r:Receipt) {
 if(r.sourceDomain!=='FRENCH_WARD_DROP'||!r.receiptId||!r.origin.principalId||!r.storageKey||!r.etag||!r.mediaType||! /^[a-f0-9]{64}$/.test(r.sha256)||!Number.isSafeInteger(r.byteLength)||r.byteLength<1||r.byteLength>250*1024*1024||!Number.isFinite(r.receivedAt.getTime())) throw Error('Invalid inspection receipt');
 if(r.origin.kind==='RECIPIENT_GRANT'){if(!r.origin.grantId)throw Error('Missing grant');}else if(r.origin.kind!=='ADMINISTRATIVE')throw Error('Invalid origin');
}
export function identity(r:Receipt):string {validateReceipt(r);return JSON.stringify([r.sourceDomain,r.receiptId,r.origin.kind,r.origin.principalId,r.origin.kind==='RECIPIENT_GRANT'?r.origin.grantId:null,r.storageKey,r.sha256,r.etag,r.byteLength,r.mediaType,r.receivedAt.toISOString()]);}
export function assertSameReceipt(a:Receipt,b:Receipt){if(identity(a)!==identity(b))throw Error('Conflicting inspection receipt');}
