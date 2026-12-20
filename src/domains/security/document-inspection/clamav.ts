import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { copyFile, mkdtemp, readFile, rm, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { POLICY,MAX_DEFINITION_AGE_MS,type ScannerEvidence } from './outcome';
import type { Scan } from './worker';
const run=promisify(execFile);
const names=['main','daily','bytecode'] as const;
// Restrict clearance to independently authenticated signed CVD snapshots.
// CLD/local/custom databases are deliberately not trusted by this initial adapter.
// A provisioned updater and scanner resource isolation remain deployment gates.
export function makeClamAVScanner(config:{cvdDirectory:string;clamscan:string;sigtool:string}):Scan {
 if(![config.cvdDirectory,config.clamscan,config.sigtool].every(p=>p.startsWith('/')))throw Error('Absolute trusted scanner paths required');
 return async(file,mediaType,signal)=>{
  const dir=await mkdtemp(join(tmpdir(),'axpt-cvd-'));
  try{
   const signatures={} as ScannerEvidence['definitions'];
   const definitionVersions={} as ScannerEvidence['definitionVersions'];
   let built=NaN;
   const options={signal,timeout:120_000,maxBuffer:512*1024,env:{ NODE_ENV: "production" as const,PATH:'/usr/bin:/bin',LANG:'C',LC_ALL:'C'}};
   for(const n of names){
    const dest=join(dir,n+'.cvd');await copyFile(join(config.cvdDirectory,n+'.cvd'),dest);await chmod(dest,0o400);
    const info=await run(config.sigtool,['--info',dest],options);
    if(info.stderr.trim()||!/^Verification OK\.?\s*$/m.test(info.stdout))throw Error('Unverified signature DB');
    const v=Number(info.stdout.match(/^Version:\s*(\d+)\s*$/m)?.[1]);if(!Number.isSafeInteger(v)||v<1)throw Error('Missing definition version');definitionVersions[n]=v;
    signatures[n]=createHash('sha256').update(await readFile(dest)).digest('hex');
    if(n==='daily'){const m=info.stdout.match(/^Build time:\s*(.+)$/m);built=Date.parse(m?.[1]??'');}
   }
   const age=Date.now()-built;
   if(!Number.isFinite(age)||age<0||age>MAX_DEFINITION_AGE_MS)throw Error('Stale definitions');
   const version=await run(config.clamscan,['--version'],options);
   const engine=version.stdout.trim().split('/')[0];
   if(version.stderr.trim()||engine!=='ClamAV 1.5.5')throw Error('Unknown engine');
   const scanner:ScannerEvidence={engine,definitions:signatures,definitionVersions,dailyBuiltAt:new Date(built).toISOString(),signatureVerified:true,policy:POLICY};
   let result:{stdout:string;stderr:string};let code=0;
   try{result=await run(config.clamscan,['--database='+dir,'--scan-archive=yes','--alert-encrypted=yes','--alert-exceeds-max=yes','--alert-broken=yes','--max-filesize=250M','--max-scansize=1024M','--max-recursion=10','--max-files=10000','--max-scantime=120000',file],{...options,timeout:150_000});}
   catch(e){const err=e as {code?:number;stdout?:string;stderr?:string};if(err.code!==1)throw Error('Scanner failed');code=1;result={stdout:err.stdout??'',stderr:err.stderr??''};}
   // Warnings including the unresolved X509 diagnostics never produce a pass.
   if(result.stderr.trim()||/(?:X509|warning|error|limit exceeded)/i.test(result.stdout))throw Error('Ambiguous scanner diagnostics');
   for(const n of names)if(createHash('sha256').update(await readFile(join(dir,n+'.cvd'))).digest('hex')!==signatures[n])throw Error('Definition snapshot changed');
   if(code===1){
    if(/Heuristics\.(?:Encrypted|Limits\.Exceeded|Broken)/i.test(result.stdout))return {disposition:'UNSCANNABLE',reason:'INSPECTION_LIMIT_OR_ENCRYPTION',scanner};
    if(/ FOUND\s*$/m.test(result.stdout))return {disposition:'THREAT_DETECTED',reason:'THREAT_DETECTED',scanner};
    throw Error('Ambiguous detection');
   }
   if(!result.stdout.split(/\r?\n/).includes(file+': OK')||!/^Scanned files:\s*1\s*$/m.test(result.stdout)||!/^Infected files:\s*0\s*$/m.test(result.stdout))throw Error('Incomplete scanner summary');
   // Container coverage (including nested member-count limits) is not yet qualified.
   // Deliberately withhold clean container/PDF clearance until real engine tests.
   if(!['image/jpeg','image/png','video/mp4','video/quicktime'].includes(mediaType))return {disposition:'UNSCANNABLE',reason:'COVERAGE_NOT_QUALIFIED',scanner};
   return {disposition:'SCAN_PASSED',reason:'COMPLETE_SCAN',scanner};
  }finally{await rm(dir,{recursive:true,force:true});}
 };
}
