import type { Receipt, Disposition } from './contract';
export const POLICY = 'SEC-DOC-01B/1';
export const MAX_DEFINITION_AGE_MS = 48*60*60*1000;
export type Observed = {sha256:string;etag:string;byteLength:number;mediaType:string};
export type ScannerEvidence = {engine:string; definitions:{main:string;daily:string;bytecode:string};definitionVersions:{main:number;daily:number;bytecode:number};dailyBuiltAt:string;signatureVerified:true;policy:string};
export type TerminalDisposition=Exclude<Disposition,'PENDING_SCAN'>;
export type Outcome = {disposition:TerminalDisposition;reason:string;observed?:Observed;scanner?:ScannerEvidence};
const observedMatches = (r:Receipt,o:Observed|undefined) => !!o&&o.sha256===r.sha256&&o.etag===r.etag&&o.byteLength===r.byteLength&&o.mediaType===r.mediaType;
export function assertOutcome(r:Receipt,o:Outcome,now=Date.now()) {
 if(!['SCAN_PASSED','THREAT_DETECTED','UNSCANNABLE','SCAN_FAILED','INTEGRITY_FAILED'].includes(o.disposition))throw Error('Invalid outcome');
 if(!/^[A-Z0-9_]{1,80}$/.test(o.reason))throw Error('Invalid reason');
 if(o.disposition==='SCAN_FAILED'||o.disposition==='INTEGRITY_FAILED'){if(o.observed||o.scanner)throw Error('Failure evidence must be reason-only');return;}
 if(!observedMatches(r,o.observed))throw Error('Inspection object mismatch');
 const s=o.scanner;
 if(!s||s.signatureVerified!==true||s.policy!==POLICY||!/^ClamAV [0-9.]+$/.test(s.engine)||
    !s.definitionVersions||![s.definitionVersions.main,s.definitionVersions.daily,s.definitionVersions.bytecode].every(v=>Number.isSafeInteger(v)&&v>0)||
    !s.definitions||![s.definitions.main,s.definitions.daily,s.definitions.bytecode].every(v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)))throw Error('Signature evidence unavailable');
 const age=now-Date.parse(s.dailyBuiltAt);
 if(!Number.isFinite(age)||age<0||age>MAX_DEFINITION_AGE_MS)throw Error('Definitions stale or invalid');
 if(o.disposition==='SCAN_PASSED'&&o.reason!=='COMPLETE_SCAN')throw Error('Incomplete scan');
}
export function qualifiesStoredPass(r:Receipt,o:Outcome,completedAt:Date){
 try{assertOutcome(r,o,completedAt.getTime());return o.disposition==='SCAN_PASSED';}catch{return false;}
}
