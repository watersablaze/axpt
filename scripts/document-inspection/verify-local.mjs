import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
// Node 24 type stripping only: extensionless TypeScript imports match AXPT bundler.
registerHooks({resolve(specifier,context,next){try{return next(specifier,context)}catch(e){if(specifier.startsWith('.')&&!specifier.endsWith('.ts'))return next(specifier+'.ts',context);throw e}}});
const base='../../src/domains/security/document-inspection/';
const {identity,assertSameReceipt}=await import(base+'contract.ts');
const {assertOutcome,POLICY}=await import(base+'outcome.ts');
const {inspectClaim,checkSignedUrl}=await import(base+'worker.ts');
const {inspectionAllowsRetrieval}=await import(base+'retrieval.ts');
const {registerReceiptInspection,resolveFrenchWardReceipt,commitReceiptWithInspection}=await import(base+'registration.ts');
const data=Buffer.from('synthetic local fixture');
const hash=createHash('sha256').update(data).digest('hex');
const r={sourceDomain:'FRENCH_WARD_DROP',receiptId:'r',origin:{kind:'RECIPIENT_GRANT',principalId:'p',grantId:'g'},storageKey:'french-ward/drop/v1/g/r',sha256:hash,etag:'"fixture"',byteLength:data.length,mediaType:'image/png',receivedAt:new Date(0)};
const expiry=new Date(Date.now()+300_000),host='fixture.private.blob.vercel-storage.com';
const url='https://'+host+'/'+r.storageKey+'?cache=0&opaque=fixture';
const validUntil=Date.now()+120_000;
const scanner={engine:'ClamAV 1.5.5',definitions:{main:'a'.repeat(64),daily:'b'.repeat(64),bytecode:'c'.repeat(64)},definitionVersions:{main:1,daily:1,bytecode:1},dailyBuiltAt:new Date(Date.now()-1000).toISOString(),signatureVerified:true,policy:POLICY};
const pass={disposition:'SCAN_PASSED',reason:'COMPLETE_SCAN',scanner,observed:{sha256:hash,etag:r.etag,byteLength:r.byteLength,mediaType:r.mediaType}};
const okScan=async(file)=>{assert.deepEqual(await readFile(file),data);return {disposition:'SCAN_PASSED',reason:'COMPLETE_SCAN',scanner}};
const response=(bytes=data,headers={})=>new Response(bytes,{headers:{etag:r.etag,'content-length':String(r.byteLength),'content-type':r.mediaType,...headers}});
for(const [name,patch] of Object.entries({etag:{etag:'other'},key:{storageKey:'other'},hash:{sha256:'b'.repeat(64)},size:{byteLength:2},origin:{origin:{kind:'ADMINISTRATIVE',principalId:'p'}},timestamp:{receivedAt:new Date(1)}}))
 test('receipt conflict '+name,()=>assert.throws(()=>assertSameReceipt(r,{...r,...patch})));
test('receipt identical',()=>assertSameReceipt(r,structuredClone(r)));
test('admin origin',()=>identity({...r,origin:{kind:'ADMINISTRATIVE',principalId:'a'}}));
for(const patch of [{sha256:'bad'},{byteLength:0},{byteLength:262144001},{origin:{kind:'RECIPIENT_GRANT',principalId:'p',grantId:''}}])
 test('invalid receipt '+JSON.stringify(patch),()=>assert.throws(()=>identity({...r,...patch})));
for(const x of [url.replace('https:','http:'),url.replace(host,'attacker.example'),url.replace('/v1/g/r','/v1/g/x'),url.replace('cache=0','cache=1')])
 test('unsafe transport denied '+x.split('?')[0],()=>assert.throws(()=>checkSignedUrl(x,host,r.storageKey)));
test('synthetic signed read contract',async()=>{const o=await inspectClaim(r,url,host,expiry,validUntil,okScan,async(u,opts)=>{assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');return response()});assert.equal(o.disposition,'SCAN_PASSED')});
test('expired URL denied without fetch',async()=>{let called=false;const o=await inspectClaim(r,url,host,expiry,1,okScan,async()=>{called=true;return response()});assert.equal(o.disposition,'SCAN_FAILED');assert.equal(called,false)});
for(const [name,f,expected] of [
 ['mismatched etag',async()=>response(data,{etag:'wrong'}),'INTEGRITY_FAILED'],
 ['mismatched hash',async()=>response(Buffer.alloc(data.length)),'INTEGRITY_FAILED'],
 ['overlong bytes',async()=>response(Buffer.alloc(data.length+1)),'INTEGRITY_FAILED'],
 ['truncated bytes',async()=>response(Buffer.alloc(data.length-1)),'SCAN_FAILED'],
 ['denied read',async()=>new Response(null,{status:403}),'SCAN_FAILED'],
 ['missing metadata',async()=>new Response(data),'SCAN_FAILED'],
 ['TLS diagnostic',async()=>{throw Error('X509 certificate failure')},'SCAN_FAILED'],
 ])test(name,async()=>{let scanned=false;const o=await inspectClaim(r,url,host,expiry,validUntil,async()=>{scanned=true;return okScan('')},f);assert.equal(o.disposition,expected);assert.equal(scanned,false)});
for(const [reason,s] of [['stale',{...scanner,definitionVersions:{main:1,daily:1,bytecode:1},dailyBuiltAt:new Date(0).toISOString()}],['unauthenticated',{...scanner,signatureVerified:false}],['unknown policy',{...scanner,policy:'other'}]])
 test(reason+' signature deny',()=>assert.throws(()=>assertOutcome(r,{...pass,scanner:s})));
test('incomplete scan denies pass',()=>assert.throws(()=>assertOutcome(r,{...pass,reason:'PARTIAL'})));
test('scanner throws fail closed',async()=>assert.equal((await inspectClaim(r,url,host,expiry,validUntil,async()=>{throw Error('scanner failed')},async()=>response())).disposition,'SCAN_FAILED'));
for(const disposition of ['THREAT_DETECTED','UNSCANNABLE'])test('worker propagates '+disposition,async()=>assert.equal((await inspectClaim(r,url,host,expiry,validUntil,async()=>({disposition,reason:'FIXTURE',scanner}),async()=>response())).disposition,disposition));
const row={...r,originKind:r.origin.kind,principalId:'p',grantId:'g',id:'i',disposition:'SCAN_PASSED',attempt:1,leaseId:null,workerId:null,leaseExpiresAt:null,effectiveEventId:'e',evidence:pass,eventDisposition:'SCAN_PASSED',eventAt:new Date(),eventAttempt:1};
test('retrieval only identity-bound current pass',async()=>assert.equal(await inspectionAllowsRetrieval({$queryRaw:async()=>[row]},r),true));
for(const disposition of ['PENDING_SCAN','THREAT_DETECTED','UNSCANNABLE','SCAN_FAILED','INTEGRITY_FAILED'])
 test('retrieval denied '+disposition,async()=>assert.equal(await inspectionAllowsRetrieval({$queryRaw:async()=>[{...row,disposition}]},r),false));
for(const patch of [{sha256:'f'.repeat(64)},{eventAttempt:2},{eventDisposition:'SCAN_FAILED'},{leaseId:'leased'},{evidence:{...pass,observed:undefined}},{principalId:'other'}])
 test('retrieval wrong evidence '+Object.keys(patch)[0],async()=>assert.equal(await inspectionAllowsRetrieval({$queryRaw:async()=>[{...row,...patch}]},r),false));
test('missing registration fails closed',async()=>assert.equal(await inspectionAllowsRetrieval({$queryRaw:async()=>[]},r),false));
test('top level client invalid for registration',async()=>await assert.rejects(registerReceiptInspection({$transaction:()=>{}},r)));
const recipientSource={...r,grantId:'g',contextOrigin:'RECIPIENT_INVITATION',recipientUserId:'p',issuedByUserId:'issuer',hasCredential:true,hasRecipientName:true};
const adminSource={...recipientSource,contextOrigin:'ADMINISTRATIVE_INTAKE',recipientUserId:null,issuedByUserId:'actual-admin',hasCredential:false,hasRecipientName:false};
const txSource=(source)=>({$queryRaw:async()=>source?[source]:[]});
test('recipient origin uses actual recipient, not invitation issuer',async()=>assert.deepEqual((await resolveFrenchWardReceipt(txSource(recipientSource),'r')).origin,r.origin));
test('administrative origin uses actual context owner without recipient grant',async()=>assert.deepEqual((await resolveFrenchWardReceipt(txSource(adminSource),'r')).origin,{kind:'ADMINISTRATIVE',principalId:'actual-admin'}));
for(const [name,source] of Object.entries({
 'admin with invitation credential':{...adminSource,hasCredential:true},
 'admin with recipient':{...adminSource,recipientUserId:'p'},
 'recipient without credential':{...recipientSource,hasCredential:false},
 'unknown origin':{...recipientSource,contextOrigin:'UNKNOWN'},
 'wrong custody key':{...recipientSource,storageKey:'other'},
 'uncommitted receipt':{...recipientSource,receivedAt:null},
 'missing custody':null,
}))test('authoritative origin denied '+name,async()=>await assert.rejects(resolveFrenchWardReceipt(txSource(source),'r')));
test('receipt write and registration require same transaction handle',async()=>{
 let called=false;
 await assert.rejects(commitReceiptWithInspection({$transaction:()=>{}},'r',async()=>{called=true}));
 assert.equal(called,false);
});
test('source seam: verified receipt and registration precede response inside transaction',async()=>{
 const source=await readFile(new URL('../../src/domains/institutions/french-ward/document-drop/server.ts',import.meta.url),'utf8');
 const marker='await commitReceiptWithInspection(tx,id,()=>tx.frenchWardDropFile.update';
 const boundary=source.indexOf(marker),verified=source.indexOf('await verifyDropBlob(file,deadlineAt,get)');
 const transaction=source.indexOf('return await prisma.$transaction(async tx=>',verified);
 assert.ok(verified>=0&&transaction>verified&&boundary>transaction);
 assert.ok(source.indexOf('return {id,received:true}',boundary)>boundary);
});
test('source seam: requester and inspection gate precede private download',async()=>{
 const source=await readFile(new URL('../../app/api/admin/french-ward/document-inbox/[id]/route.ts',import.meta.url),'utf8');
 const auth=source.indexOf('await lockOperator(tx,actor)'), gate=source.indexOf('await inspectionAllowsRetrieval(tx,receipt)');
 const read=source.indexOf('await verifiedAttachment(receipt,get,async()=>');
 assert.ok(auth>=0&&gate>auth&&read>gate);
 const denied=source.indexOf('if(!selected)return fail()',gate);
 assert.ok(denied>gate&&denied<read);
 const finalAuth=source.indexOf('const current=await operator()',read);
 const finalLock=source.indexOf('await lockOperator(tx,current)',finalAuth);
 const identity=source.indexOf('assertSameReceipt(receipt,latest)',finalLock);
 const finalGate=source.indexOf('inspectionAllowsRetrieval(tx,latest)',identity);
 assert.ok(finalAuth>read&&finalLock>finalAuth&&identity>finalLock&&finalGate>identity);
 assert.ok(source.indexOf('return new Response(stream',finalGate)>finalGate);
 assert.ok(!source.includes('new Response(blob.stream'));
});
test('registration matching duplicate preserves pass (adapter fixture)',async()=>{const q={$executeRaw:async()=>0,$queryRaw:async(q)=>String(q.join(" ")).includes("FrenchWardDropFile")?[recipientSource]:[row]};assert.deepEqual(await registerReceiptInspection(q,r),{inspectionId:'i',disposition:'SCAN_PASSED'});await assert.rejects(registerReceiptInspection(q,{...r,etag:'conflict'}))});
const {makeClamAVScanner}=await import(base+'clamav.ts');
const {mkdtemp,writeFile,chmod,rm}=await import('node:fs/promises');
const {tmpdir}=await import('node:os');
const {join}=await import('node:path');
test('scanner subprocess adapter: synthetic signature, trust, stale, X509 and abort boundaries',async()=>{
 // These are explicitly fake executables; never evidence of real signature authenticity.
 const dir=await mkdtemp(join(tmpdir(),'sec-doc-adapter-test-'));
 try {
  for(const n of ['main','daily','bytecode']){
   await writeFile(join(dir,n+'.cvd'),'synthetic '+n);
   await writeFile(join(dir,n+'-123.cvd.sign'),'synthetic signature '+n);
  }
  const sig=join(dir,'sigtool'),clam=join(dir,'clamscan'),payload=join(dir,'payload'),cert=join(dir,'clamav.crt');
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l2QAAAAASUVORK5CYII=','base64');
  await writeFile(payload,png);await writeFile(cert,'synthetic trust');
  const certificateSha256=createHash('sha256').update('synthetic trust').digest('hex');
  const makeSig=async (mode='good')=>{
   const build=new Date(Date.now()-(mode==='stale'?72*3600000:1000)).toUTCString();
   const proof=mode==='invalid'?'exit 1\n':mode==='x509'?'echo "X509 store error" >&2\n':mode==='wrong-signer'?'printf "verify: Successfully verified file \'%s\' with signature \'%s\', signed by \'Other\'\\n" "$2" "${2%.cvd}-123.cvd.sign"\n':'printf "verify: Successfully verified file \'%s\' with signature \'%s\', signed by \'ClamAV_datafiles_release\'\\n" "$2" "${2%.cvd}-123.cvd.sign"\n';
   await writeFile(sig,'#!/bin/sh\n[ -f "$CVD_CERTS_DIR/clamav.crt" ] || exit 2\nif [ "$1" = "--verify" ]; then\n'+proof+'exit 0\nfi\nprintf "%s\\n" "Build time: '+build+'" "Version: 123" "Verification OK."\n');await chmod(sig,0o700);
  };
  const makeClam=async (mode='good')=>{
   await writeFile(clam,'#!/bin/sh\nif [ "$1" = "--version" ]; then echo "ClamAV 1.5.5"; exit 0; fi\ncase " $* " in *" --max-scantime=0 "*) ;; *) exit 2;; esac\ncase " $* " in *" --alert-broken-media=yes "*) ;; *) exit 2;; esac\nfor last; do :; done\n'+(mode==='x509'?'echo "X509 certificate error" >&2\n':mode==='abort'?'exec /bin/sleep 30\n':'')+'printf "%s: OK\\n" "$last"\nprintf "%s\\n" "Scanned files: 1" "Infected files: 0"\n');await chmod(clam,0o700);
  };
  await makeSig();await makeClam();
  const scan=makeClamAVScanner({cvdDirectory:dir,clamscan:clam,sigtool:sig,certificateFile:cert,certificateSha256});
  const invoke=()=>scan(payload,'image/png',AbortSignal.timeout(10000));
  assert.equal((await invoke()).disposition,'SCAN_PASSED');
  assert.equal((await scan(payload,'application/zip',AbortSignal.timeout(10000))).disposition,'UNSCANNABLE');
  await writeFile(payload,data);assert.equal((await invoke()).disposition,'UNSCANNABLE');await writeFile(payload,png);
  await makeClam('x509');await assert.rejects(invoke(),/diagnostics/);
  await makeClam();for(const mode of ['invalid','x509','wrong-signer','stale']){await makeSig(mode);await assert.rejects(invoke());}
  await makeSig();await rm(join(dir,'daily-123.cvd.sign'));await assert.rejects(invoke(),/detached/);
  await writeFile(join(dir,'daily-123.cvd.sign'),'synthetic signature daily');
  await writeFile(cert,'wrong trust');await assert.rejects(invoke(),/Untrusted/);await writeFile(cert,'synthetic trust');
  await makeClam('abort');await assert.rejects(scan(payload,'image/png',AbortSignal.timeout(1000)));
 }finally{await rm(dir,{recursive:true,force:true})}
});
test('worker completion never includes signed URL',async()=>{
 const {runInspectionOnce}=await import(base+'worker.ts');
 let completed=false;
 assert.equal(await runInspectionOnce({claim:async()=>({inspectionId:'i',attempt:1,leaseId:'l',workerId:'w',receipt:r,leaseExpiresAt:expiry,presignedUrl:url,validUntil}),complete:async(claim,outcome)=>{assert.deepEqual(claim,{inspectionId:'i',attempt:1,leaseId:'l',workerId:'w'});assert.equal(outcome.disposition,'SCAN_PASSED');completed=true}},host,okScan,async()=>response()),true);
 assert.equal(completed,true);
});

for(const [name,readExpiry,leaseExpiry] of [
 ['missing',undefined,expiry],
 ['null',null,expiry],
 ['string',String(validUntil),expiry],
 ['nonfinite',NaN,expiry],
 ['fractional',validUntil+0.5,expiry],
 ['expired',Date.now()-1,expiry],
 ['excessive duration',Date.now()+180000,expiry],
 ['beyond lease margin',Date.now()+60000,new Date(Date.now()+65000)]
]){
 test('explicit read expiry denies '+name,async()=>{
  let fetched=false,scanned=false;
  const result=await inspectClaim(r,url,host,leaseExpiry,readExpiry,
    async()=>{scanned=true;return okScan('')},
    async()=>{fetched=true;return response()});
  assert.equal(result.disposition,'SCAN_FAILED');
  assert.equal(result.reason,'INVALID_READ_EXPIRY');
  assert.equal(fetched,false);
  assert.equal(scanned,false);
 });
}
