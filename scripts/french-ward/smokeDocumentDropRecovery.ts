import assert from "node:assert/strict";
import { probeDropBlob, VerificationDeadline, metadataProbeDeadlineMs, metadataProbeSlotMs, maxMetadataProbes } from "../../src/domains/institutions/french-ward/document-drop/verification";
async function main(){
  const key="qa/synthetic";
  const seen:{signal?:AbortSignal}={};
  assert.equal(await probeDropBlob(key,Date.now()+5000,async(k,signal)=>{
    assert.equal(k,key);seen.signal=signal;return false;
  }),false);
  assert.ok(seen.signal?.aborted);console.log("PASS missing metadata is explicit and request closed");
  assert.equal(await probeDropBlob(key,Date.now()+5000,async()=>true),true);
  console.log("PASS present metadata permits independent admission");
  await assert.rejects(probeDropBlob(key,Date.now()+5000,async()=>{throw Error("Provider unavailable");}),/Provider unavailable/);
  console.log("PASS provider errors are not treated as absence");
  const stalled:{signal?:AbortSignal}={};
  await assert.rejects(probeDropBlob(key,Date.now()+150,async(_k,signal)=>{
    stalled.signal=signal;return new Promise<never>(()=>{});
  }),VerificationDeadline);
  assert.ok(stalled.signal?.aborted);console.log("PASS stalled metadata request is actively aborted");
  let opened=false;
  await assert.rejects(probeDropBlob(key,Date.now()-1,async()=>{opened=true;return true;}),VerificationDeadline);
  assert.equal(opened,false);console.log("PASS expired slot never opens storage");
  assert.ok(metadataProbeDeadlineMs<metadataProbeSlotMs);
  assert.equal(maxMetadataProbes,1000);
  console.log("PASS durable probe ceiling and slot relationship");
  console.log("FW_DROP_RECOVERY_SMOKE_PASS 6");
}
main().catch(e=>{console.error(e);process.exitCode=1;});
