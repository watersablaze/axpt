import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdtemp, mkdir, readdir, realpath, rm, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, isAbsolute } from 'node:path';
import { performance } from 'node:perf_hooks';
import { POLICY,MAX_DEFINITION_AGE_MS,type ScannerEvidence } from './outcome';
import type { Scan } from './worker';
import { eligibleMedia } from './media-eligibility';
const run=promisify(execFile);
const names=['main','daily','bytecode'] as const;
const signer='ClamAV_datafiles_release';
const deadlineMs=120_000;
const digest=async(file:string,signal:AbortSignal)=>{
 const hash=createHash('sha256');
 signal.throwIfAborted();
 const stream=createReadStream(file);
 const abort=()=>stream.destroy();
 signal.addEventListener('abort',abort,{once:true});
 try{
  signal.throwIfAborted();
  for await(const chunk of stream){
   signal.throwIfAborted();
   hash.update(chunk);
  }
  signal.throwIfAborted();
  return hash.digest('hex');
 }finally{
  signal.removeEventListener('abort',abort);
  stream.destroy();
 }
};
const freshness=(built:number)=>{
 const age=Date.now()-built;
 if(!Number.isFinite(age)||age<0||age>MAX_DEFINITION_AGE_MS)throw Error('Stale definitions');
};
// Use a coherent, private signed CVD snapshot. The root hash is trusted worker
// configuration, never supplied by a receipt, grant, or remote response.
export function makeClamAVScanner(config:{cvdDirectory:string;clamscan:string;sigtool:string;certificateFile:string;certificateSha256:string}):Scan {
 if(![config.cvdDirectory,config.clamscan,config.sigtool,config.certificateFile].every(p=>typeof p==='string'&&isAbsolute(p))||
    !/^[a-f0-9]{64}$/.test(config.certificateSha256))throw Error('Absolute trusted scanner paths and pinned certificate required');
 return async(file,mediaType,signal)=>{
  if(!isAbsolute(file))throw Error('Absolute artifact path required');
  signal.throwIfAborted();
  const root=await mkdtemp(join(tmpdir(),'axpt-cvd-'));
  try{
   const dir=await realpath(root),db=join(dir,'db'),certs=join(dir,'certs'),scratch=join(dir,'scratch');
   await mkdir(db,{mode:0o700});await mkdir(certs,{mode:0o700});await mkdir(scratch,{mode:0o700});
   const pinned=join(certs,'clamav.crt');
   await copyFile(config.certificateFile,pinned);await chmod(pinned,0o400);
   if(await digest(pinned,signal)!==config.certificateSha256)throw Error('Untrusted scanner certificate');
   const signatures={} as ScannerEvidence['definitions'];
   const definitionVersions={} as ScannerEvidence['definitionVersions'];
   const snapshot=new Map<string,string>([[pinned,config.certificateSha256]]);
   const entries=await readdir(config.cvdDirectory);
   let built=NaN;
   const options={signal,timeout:deadlineMs,killSignal:'SIGKILL' as const,maxBuffer:512*1024,env:{NODE_ENV:'production' as const,PATH:'/usr/bin:/bin',LANG:'C',LC_ALL:'C',TZ:'UTC',CVD_CERTS_DIR:certs,TMPDIR:scratch}};
   for(const n of names){
    signal.throwIfAborted();
    const sides=entries.filter(e=>new RegExp('^'+n+'-[1-9][0-9]*\\.cvd\\.sign$').test(e));
    if(sides.length!==1)throw Error('Missing or ambiguous detached definition signature');
    const dest=join(db,n+'.cvd'),side=join(db,sides[0]);
    await copyFile(join(config.cvdDirectory,n+'.cvd'),dest);await chmod(dest,0o400);
    await copyFile(join(config.cvdDirectory,sides[0]),side);await chmod(side,0o400);
    signatures[n]=await digest(dest,signal);snapshot.set(dest,signatures[n]);snapshot.set(side,await digest(side,signal));
    const info=await run(config.sigtool,['--info',dest],options);
    if(info.stderr.trim()||/X509|\bwarning\b|\berror\b/i.test(info.stdout)||!/^Verification OK\.?\s*$/m.test(info.stdout))throw Error('Unverified signature DB');
    const v=Number(info.stdout.match(/^Version:\s*(\d+)\s*$/m)?.[1]);
    if(!Number.isSafeInteger(v)||v<1||sides[0]!==n+'-'+v+'.cvd.sign')throw Error('Definition signature version mismatch');
    definitionVersions[n]=v;
    const verified=await run(config.sigtool,['--verify',dest],options);
    const lines=(verified.stdout+'\n'+verified.stderr).split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
    const expected="verify: Successfully verified file '"+dest+"' with signature '"+side+"', signed by '"+signer+"'";
    if(lines.length!==1||lines[0]!==expected)throw Error('Detached signature authenticity unavailable');
    if(n==='daily')built=Date.parse(info.stdout.match(/^Build time:\s*(.+)$/m)?.[1]??'');
   }
   freshness(built);
   const version=await run(config.clamscan,['--version'],options);
   const engine=version.stdout.trim().split('/')[0];
   if(version.stderr.trim()||engine!=='ClamAV 1.5.5')throw Error('Unknown engine');
   const scanner:ScannerEvidence={engine,definitions:signatures,definitionVersions,dailyBuiltAt:new Date(built).toISOString(),signatureVerified:true,policy:POLICY};
   let result:{stdout:string;stderr:string};let code=0;
   const artifact=await realpath(file);
   const start=performance.now();
   // ClamAV's internal scan-time cutoff can report skipped data as clean.
   // Disable that cutoff only under this process-wide, hard-kill deadline.
   try{result=await run(config.clamscan,['--database='+db,'--scan-archive=yes','--alert-encrypted=yes','--alert-exceeds-max=yes','--alert-broken=yes','--alert-broken-media=yes','--max-filesize=250M','--max-scansize=1024M','--max-recursion=10','--max-files=10000','--max-scantime=0',artifact],options);}
   catch(e){const err=e as {code?:number;stdout?:string;stderr?:string;signal?:string;killed?:boolean};if(err.code!==1||err.signal||err.killed)throw Error('Scanner failed');code=1;result={stdout:err.stdout??'',stderr:err.stderr??''};}
   signal.throwIfAborted();
   if(performance.now()-start>=deadlineMs)throw Error('Scanner deadline exceeded');
   // X509 and all ambiguous runtime diagnostics remain fail-closed.
   if(result.stderr.trim()||/(?:X509|\bwarning\b|\berror\b|limit exceeded)/i.test(result.stdout))throw Error('Ambiguous scanner diagnostics');
   for(const [path,hash] of snapshot)if(await digest(path,signal)!==hash)throw Error('Definition or trust snapshot changed');
   freshness(built);signal.throwIfAborted();
   if(code===1){
    const found=result.stdout.split(/\r?\n/).filter(line=>/ FOUND\s*$/.test(line));
    if(!found.length)throw Error('Ambiguous detection');
    if(found.some(line=>!/Heuristics\.(?:Encrypted|Limits\.Exceeded|Broken)/i.test(line)))return {disposition:'THREAT_DETECTED',reason:'THREAT_DETECTED',scanner};
    return {disposition:'UNSCANNABLE',reason:'INSPECTION_LIMIT_OR_ENCRYPTION',scanner};
   }
   if(!result.stdout.split(/\r?\n/).includes(artifact+': OK')||!/^Scanned files:\s*1\s*$/m.test(result.stdout)||!/^Infected files:\s*0\s*$/m.test(result.stdout))throw Error('Incomplete scanner summary');
   if(!await eligibleMedia(file,mediaType,signal))return {disposition:'UNSCANNABLE',reason:'COVERAGE_NOT_QUALIFIED',scanner};
   freshness(built);signal.throwIfAborted();
   return {disposition:'SCAN_PASSED',reason:'COMPLETE_SCAN',scanner};
  }finally{await rm(root,{recursive:true,force:true});}
 };
}
