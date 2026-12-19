import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { credentialPattern, parseFile, hasSignature, maxFileBytes, formats, dropEnabled, maxGrantBytes } from "../../src/domains/institutions/french-ward/document-drop/contract";
let count=0;
const test=(label:string,run:()=>void)=>{run();console.log("PASS "+label);count++;};
const valid={id:randomUUID(),name:"Proposal.pdf",size:1024,context:"Company",notes:"Notes"};
test("valid PDF metadata",()=>assert.equal(parseFile(valid).mediaType,"application/pdf"));
for(const name of ["../../secret.pdf","a\\b.pdf","evil.exe","noextension","x.svg","x.html","x.docm","__proto__","a\u202e.pdf","a\n.pdf"]){
  test("reject unsafe or unsupported name "+JSON.stringify(name),()=>assert.throws(()=>parseFile({...valid,name})));
}
for(const size of [0,-1,1.5,Infinity,maxFileBytes+1]){
  test("reject invalid file size "+size,()=>assert.throws(()=>parseFile({...valid,size})));
}
test("accept maximum multipart video",()=>assert.equal(parseFile({...valid,name:"field.MP4",size:maxFileBytes}).byteLength,maxFileBytes));
test("all format mappings",()=>{for(const [ext,mime] of Object.entries(formats))assert.equal(parseFile({...valid,name:"sample."+ext}).mediaType,mime);});
test("invalid id",()=>assert.throws(()=>parseFile({...valid,id:"../secret"})));
test("long note",()=>assert.throws(()=>parseFile({...valid,notes:"x".repeat(1001)})));
test("invalid context",()=>assert.throws(()=>parseFile({...valid,context:{}})));
test("credential shape",()=>{assert(credentialPattern.test("a".repeat(64)));assert(!credentialPattern.test("a".repeat(63)));assert(!credentialPattern.test("G".repeat(64)));});
test("PDF magic",()=>assert(hasSignature("application/pdf",Buffer.from("%PDF-1.7"))));
test("JPEG magic",()=>assert(hasSignature("image/jpeg",Uint8Array.of(255,216,255))));
test("PNG magic",()=>assert(hasSignature("image/png",Uint8Array.of(137,80,78,71,13,10,26,10))));
test("ZIP signature",()=>assert(hasSignature("application/zip",Uint8Array.of(80,75,3,4))));
test("MP4 signature",()=>assert(hasSignature("video/mp4",Buffer.from("\0\0\0\x18ftyp"))));
test("reject MIME mismatch",()=>assert(!hasSignature("application/pdf",Buffer.from("PK\x03\x04"))));
test("reject forged ZIP header",()=>assert(!hasSignature("application/zip",Buffer.from("PKxx"))));
test("reject unsupported MIME",()=>assert(!hasSignature("text/html",Buffer.from("<html>"))));
test("default disabled",()=>{const old=process.env.FW_DOCUMENT_DROP_ENABLED;delete process.env.FW_DOCUMENT_DROP_ENABLED;assert(!dropEnabled());if(old!==undefined)process.env.FW_DOCUMENT_DROP_ENABLED=old;});
test("quota larger than a file",()=>assert(maxGrantBytes>maxFileBytes));
console.log("FW_DOCUMENT_DROP_CONTRACT_PASS "+count);
