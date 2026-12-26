import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
registerHooks({resolve(s,c,n){try{return n(s,c)}catch(e){if(s.startsWith('.')&&!s.endsWith('.ts'))return n(s+'.ts',c);throw e}}});
const {eligibleMedia}=await import('../../src/domains/security/document-inspection/media-eligibility.ts');
const {hasSignature}=await import('../../src/domains/documents/media-signature.ts');
const {hasSignature:fwSignature}=await import('../../src/domains/institutions/french-ward/document-drop/contract.ts');
const [fixtures,...scannerArgs]=process.argv.slice(2);
assert.ok(fixtures);
assert.equal(fwSignature,hasSignature);
const types={jpg:'image/jpeg',png:'image/png',pdf:'application/pdf',zip:'application/zip',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',mp4:'video/mp4',mov:'video/quicktime'};
const cases=Object.entries(types).map(([ext,type])=>['clean.'+ext,type,true]);
cases.push(['descriptor.zip',types.zip,true],['clean.zip',types.docx,false],['clean.xlsx',types.docx,false],['clean.zip',types.png,false],['clean.mov',types.mp4,false],['clean.mp4',types.mov,false],['bad.jpg',types.jpg,false],['bad.pdf',types.pdf,false],['bad.mp4',types.mp4,false],['bad-crc.zip',types.zip,false],['bad-local.zip',types.zip,false],['truncated.zip',types.zip,false],['traversal.zip',types.zip,false],['encrypted.zip',types.zip,false],['spoof.docx',types.docx,false]);
for(const [file,type,expected] of cases){
 const result=await eligibleMedia(join(fixtures,file),type,AbortSignal.timeout(30000));assert.equal(result,expected,file+' '+type);console.log('PASS_MEDIA_GATE',file,type,expected?'ELIGIBLE':'RESTRICTED');
}
console.log('MEDIA_GATE_ASSERTIONS_PASS='+cases.length);
if(scannerArgs.length){
 const {makeClamAVScanner}=await import('../../src/domains/security/document-inspection/clamav.ts');
 const [cvdDirectory,clamscan,sigtool,certificateFile,certificateSha256]=scannerArgs;
 const scan=makeClamAVScanner({cvdDirectory,clamscan,sigtool,certificateFile,certificateSha256});
 const genuineCases=Object.entries(types).map(([ext,type])=>['clean.'+ext,type,'SCAN_PASSED']);
 genuineCases.push(['clean.xlsx',types.docx,'UNSCANNABLE'],['clean.zip',types.png,'UNSCANNABLE'],['eicar.zip',types.zip,'THREAT_DETECTED'],['encrypted.zip',types.zip,'UNSCANNABLE']);
 const {inspectClaim}=await import('../../src/domains/security/document-inspection/worker.ts');
 const {createHash}=await import('node:crypto');
 for(const [file,type,expected] of genuineCases){
  const bytes=await readFile(join(fixtures,file)),now=Date.now(),host='fixture.private.blob.vercel-storage.com';
  const receipt={sourceDomain:'FRENCH_WARD_DROP',receiptId:'r',origin:{kind:'RECIPIENT_GRANT',principalId:'p',grantId:'g'},storageKey:'french-ward/drop/v1/g/r',sha256:createHash('sha256').update(bytes).digest('hex'),etag:'"synthetic"',byteLength:bytes.length,mediaType:type,receivedAt:new Date(now)};
  const result=await inspectClaim(receipt,'https://'+host+'/'+receipt.storageKey+'?cache=0&opaque=fixture',host,new Date(now+540000),now+120000,scan,async()=>new Response(bytes,{headers:{etag:receipt.etag,'content-length':String(bytes.length),'content-type':type}}));
  assert.equal(result.disposition,expected,file+' '+result.reason);
  assert.equal(result.observed?.sha256,receipt.sha256);assert.equal(result.scanner?.signatureVerified,true);
  console.log('PASS_GENUINE_MEDIA',file,type,expected,result.reason);
 }
 console.log('GENUINE_MEDIA_ASSERTIONS_PASS='+genuineCases.length);
}
