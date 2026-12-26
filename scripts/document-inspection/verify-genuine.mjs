import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,readdir,mkdtemp,copyFile,rm,writeFile,open} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
registerHooks({resolve(specifier,context,next){try{return next(specifier,context)}catch(e){if(specifier.startsWith('.')&&!specifier.endsWith('.ts'))return next(specifier+'.ts',context);throw e}}});
const {makeClamAVScanner}=await import('../../src/domains/security/document-inspection/clamav.ts');
const {inspectClaim}=await import('../../src/domains/security/document-inspection/worker.ts');
const [cvdDirectory,clamscan,sigtool,certificateFile,certificateSha256,fixtures]=process.argv.slice(2);
const options={cvdDirectory,clamscan,sigtool,certificateFile,certificateSha256};
const scan=makeClamAVScanner(options);
const host='fixture.private.blob.vercel-storage.com';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
let count=0;
async function evaluate(name,mediaType,expected,scanner=scan,patch={}){
 const bytes=await readFile(join(fixtures,name)),now=Date.now();
 const receipt={sourceDomain:'FRENCH_WARD_DROP',receiptId:'r',origin:{kind:'RECIPIENT_GRANT',principalId:'p',grantId:'g'},storageKey:'french-ward/drop/v1/g/r',sha256:hash(bytes),etag:'"synthetic-fixture"',byteLength:bytes.length,mediaType,receivedAt:new Date(now),...patch};
 const url='https://'+host+'/'+receipt.storageKey+'?cache=0&opaque=fixture';
 const result=await inspectClaim(receipt,url,host,new Date(now+540000),now+120000,scanner,async()=>new Response(bytes,{headers:{etag:receipt.etag,'content-length':String(bytes.length),'content-type':mediaType}}));
 assert.equal(result.disposition,expected,name+' '+result.reason);
 if(['SCAN_PASSED','THREAT_DETECTED','UNSCANNABLE'].includes(expected)){
  assert.equal(result.observed.sha256,hash(bytes));assert.equal(result.scanner.signatureVerified,true);
  assert.equal(result.scanner.engine,'ClamAV 1.5.5');
  console.log('PASS',name,mediaType,expected,result.reason,JSON.stringify(result.scanner.definitionVersions));
 }else{
  assert.equal(result.scanner,undefined);assert.equal(result.observed,undefined);
  console.log('PASS',name,mediaType,expected,result.reason);
 }
 count++;
}
await evaluate('clean.png','image/png','SCAN_PASSED');
await evaluate('clean.pdf','application/pdf','SCAN_PASSED');
await evaluate('clean.zip','application/zip','SCAN_PASSED');
await evaluate('clean.zip','image/png','UNSCANNABLE');
await evaluate('eicar.com','application/octet-stream','THREAT_DETECTED');
await evaluate('eicar.zip','application/zip','THREAT_DETECTED');
await evaluate('encrypted.zip','application/zip','UNSCANNABLE');
await evaluate('nested.zip','application/zip','UNSCANNABLE');
await evaluate('clean.png','image/png','INTEGRITY_FAILED',async()=>{throw Error('Must not scan mismatched object')},{sha256:'0'.repeat(64)});
await evaluate('clean.png','image/png','SCAN_FAILED',makeClamAVScanner({...options,certificateSha256:'0'.repeat(64)}));
const negative=await mkdtemp(join(tmpdir(),'axpt-cvd-negative-'));
try{
 const names=(await readdir(cvdDirectory)).filter(n=>/^(main|daily|bytecode)(\.cvd|-[1-9][0-9]*\.cvd\.sign)$/.test(n));
 assert.equal(names.length,6);
 for(const name of names)await copyFile(join(cvdDirectory,name),join(negative,name));
 const side=names.find(n=>/^bytecode-/.test(n));assert.ok(side);
 await rm(join(negative,side));
 const negativeScan=makeClamAVScanner({...options,cvdDirectory:negative});
 await evaluate('clean.png','image/png','SCAN_FAILED',negativeScan);
 await copyFile(join(cvdDirectory,side),join(negative,side));
 const h=await open(join(negative,'bytecode.cvd'),'r+');
 try{const {size}=await h.stat();const b=Buffer.alloc(1);await h.read(b,0,1,size-1);b[0]^=1;await h.write(b,0,1,size-1);}finally{await h.close();}
 await evaluate('clean.png','image/png','SCAN_FAILED',negativeScan);
}finally{await rm(negative,{recursive:true,force:true})}
console.log('GENUINE_ADAPTER_ASSERTIONS_PASS='+count);
