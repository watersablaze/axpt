const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const Module = require('node:module');
const path = require('node:path');
const resolverPath = path.resolve(__dirname, '../../src/domains/instruments/access/resolveKomaasChamberAdmissionWithClient.ts');
const previousLoader = Module._extensions['.ts'];
Module._extensions['.ts'] = (loadedModule, filename) => {
 const source = fs.readFileSync(filename, 'utf8');
 const compiled = ts.transpileModule(source, {
  compilerOptions: {module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020},
 });
 loadedModule._compile(compiled.outputText, filename);
};
const {resolveKomaasChamberAdmissionWithClient: resolve} = require(resolverPath);
if (previousLoader) Module._extensions['.ts'] = previousLoader;
else delete Module._extensions['.ts'];
const now=new Date('2026-11-28T00:00:00Z');
const base={id:'a',instrumentId:'i',authorityKey:'KOMAAS_CHAMBER_ENTRY_V1',action:'ENTER_KOMAAS_CHAMBER',authorityClass:'DELEGATED',holderPartyId:'p',holderParty:{id:'p',instrumentId:'i',userId:'u'},effectiveAt:new Date(0),expiresAt:null,revokedAt:null,conditions:{contract:'KOMAAS_CHAMBER_ENTRY_V1',resource:'/chambers/komaas',capability:'VIEW',individualUserId:'u',individualEligibilityEvidenceId:'e',holderPartyId:'p',instrumentId:'i'}};
const evidence={instrumentId:'i',subjectType:'AUTHORITY',subjectId:'a',contentHash:'a'.repeat(64),recordedAt:new Date(0)};
async function test(label,reason,{userId='u',instrument={id:'i',kind:'COOPERATION_FRAMEWORK',status:'EXECUTED'},rows=[base],ev=evidence}={}){
 const client={institutionalInstrument:{findUnique:async()=>instrument},instrumentAuthority:{findMany:async()=>rows},instrumentEvidence:{findUnique:async()=>ev},instrumentDelegationAcceptance:{findUnique:async()=>null}};
 assert.deepEqual(await resolve({client,userId,now}),{allowed:false,reason}); console.log('PASS',label);
}
(async()=>{
 await test('missing identity','INVALID_IDENTITY',{userId:''});
 await test('missing instrument','INSTRUMENT_INELIGIBLE',{instrument:null});
 await test('archived instrument','INSTRUMENT_INELIGIBLE',{instrument:{id:'i',kind:'COOPERATION_FRAMEWORK',status:'ARCHIVED'}});
 await test('missing authority','MISSING_OR_CONFLICTING_AUTHORITY',{rows:[]});
 await test('duplicate authority','MISSING_OR_CONFLICTING_AUTHORITY',{rows:[base,base]});
 for(const [key,value] of Object.entries({authorityClass:'RESERVED',action:'OTHER',authorityKey:'OTHER',instrumentId:'other',holderPartyId:null,holderParty:{id:'p',instrumentId:'i',userId:'other'}})) await test(key,'AUTHORITY_MISMATCH',{rows:[{...base,[key]:value}]});
 for(const [key,value] of Object.entries({revokedAt:now,expiresAt:now,effectiveAt:new Date(now.getTime()+1)})) await test(key,'AUTHORITY_INEFFECTIVE',{rows:[{...base,[key]:value}]});
 await test('missing conditions','CONDITIONS_INVALID',{rows:[{...base,conditions:null}]});
 await test('wrong resource','CONDITIONS_INVALID',{rows:[{...base,conditions:{...base.conditions,resource:'/other'}}]});
 await test('missing evidence','EVIDENCE_MISMATCH',{ev:null});
 await test('wrong subject','EVIDENCE_MISMATCH',{ev:{...evidence,subjectId:'other'}});
 await test('malformed evidence digest','EVIDENCE_MISMATCH',{ev:{...evidence,contentHash:'hash'}});
 await test('attachment alone denied','ACCEPTANCE_ABSENT');
 console.log('20/20 negative cases PASS; positive admission NOT IMPLEMENTED');
})().catch(e=>{console.error(e);process.exitCode=1});
