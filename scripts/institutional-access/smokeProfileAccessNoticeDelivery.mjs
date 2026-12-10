import assert from "node:assert/strict";
import {createDecipheriv, hkdfSync} from "node:crypto";
import {registerHooks} from "node:module";

registerHooks({
  resolve(specifier, context, next) {
    try { return next(specifier, context); }
    catch (error) {
      if (specifier.startsWith(".") &&
          !/\.[a-z]+$/i.test(specifier))
        return next(specifier + ".ts", context);
      throw error;
    }
  },
});

const {sendProfileAccessNoticeWithClient: dispatch} =
  await import("../../src/domains/institutional-access/sendProfileAccessNoticeWithClient.ts");
const {defaultProfileNoticeDraft, renderProfileAccessNotice, parseProfileNoticeDraft, PROFILE_ACCESS_URL} =
  await import("../../src/domains/institutional-access/profileAccessNotice.ts");
process.env.LOG_SECRET = "synthetic-profile-test-key";
const draft = parseProfileNoticeDraft({
  ...defaultProfileNoticeDraft,
  salutation: "Dear Recipient,",
  subject: "Personalized access",
  message: "A < B & C\r\nSecond paragraph",
  signature: "Operator\r\nFrench-Ward"
});

const {projectFrenchWardInstitutionalProfile} =
  await import("../../src/domains/institutions/french-ward/projectFrenchWardInstitutionalProfile.ts");

const profile = projectFrenchWardInstitutionalProfile();
const now = new Date("2026-10-25T12:00:00Z");
const key = label => `FW-PROFILE-TEST-${label}-20261025`;

function fixture(options = {}) {
  const email = "recipient@example.invalid";
  const recipient = {id:"recipient-1", email};
  const grant = {
    id:"grant-1",
    requestId:"request-1",
    recipientUserId:recipient.id,
    recipientEmail:email,
    scope:"PROFILE_VIEW",
    resourceReference:profile.reference,
    resourceVersion:profile.version,
    issuedAt:new Date(now.getTime()-3600000),
    expiresAt:new Date(now.getTime()+3600000),
    revokedAt:null,
    recipient,
    ...options.grant
  };
  const request = {
    id:"request-1",
    status:"APPROVED",
    scope:"PROFILE_VIEW",
    requesterEmail:email,
    resourceReference:profile.reference,
    resourceVersion:profile.version,
    grant,
    ...options.request
  };

  const records = new Map();
  const emailLogs = [], events = [], sent = [];

  const client = {
    institutionalAccessRequest:{
      findUnique:async()=>request
    },
    institutionalAccessGrant:{
      findFirst:async()=>(
        request.status==="APPROVED" &&
        !grant.revokedAt &&
        grant.issuedAt<=now &&
        grant.expiresAt>now &&
        grant.scope==="PROFILE_VIEW" &&
        grant.recipientEmail===request.requesterEmail &&
        grant.recipient.email===request.requesterEmail &&
        grant.resourceReference===profile.reference &&
        grant.resourceVersion===profile.version
          ? {id:grant.id}
          : null
      ),
    },
    profileAccessNoticeDelivery:{
      create:async({data})=>{
        if(records.has(data.deliveryKey))
          throw Object.assign(new Error("DUPLICATE_KEY"), {code:"P2002"});
        if([...records.values()].some(
          r => r.grantId === data.grantId &&
          ["SENDING","DELIVERY_UNKNOWN"].includes(r.status)
        ))
          throw Object.assign(new Error("ACTIVE_CLAIM"), {code:"P2002"});
        const record = {id:`notice-${records.size+1}`, ...data,
          messageId:null,error:null};
        records.set(data.deliveryKey,record);
        if(options.revokeAfterClaim) {
          grant.revokedAt=new Date(now);
        }
        return record;
      },
      findUnique:async({where})=>records.get(where.deliveryKey)||null,
      findFirst:async({where})=>[...records.values()].find(
        r=>r.grantId===where.grantId &&
        where.status.in.includes(r.status)
      )||null,
      update:async({where,data})=>{
        const record = [...records.values()].find(x=>x.id===where.id);
        assert.ok(record);
        Object.assign(record,data);
        return record;
      },
    },
    emailLog:{create:async({data})=>{emailLogs.push(data);return data;}},
    domainEvent:{create:async({data})=>{events.push(data);return data;}},
    $transaction:async(run)=>run(client)
  };

  const send = async mail => {
    sent.push(mail);
    if(options.provider==="reject")return {error:{message:"synthetic rejection"}};
    if(options.provider==="throw")throw new Error("synthetic timeout");
    return {data:{id:`provider-${sent.length}`}};
  };

  const call = (deliveryKey=key("INITIAL"))=>dispatch({
    client, actorUserId:"operator-1",
    requestId:request.id, deliveryKey,
    from:"French-Ward <test@example.invalid>",
    send, now, draft
  });

  return {call,request,grant,records,emailLogs,events,sent};
}

const notice=renderProfileAccessNotice();
assert.match(notice.text,/has been approved/);
assert.ok(notice.text.includes(PROFILE_ACCESS_URL));
assert.match(notice.text,/No further access request is required/);
console.log("✓ Notice includes approved recipient sign-in instructions");

{
  const f=fixture();
  const result=await f.call();
  assert.equal(result.status,"ACCEPTED");
  assert.equal(result.alreadyAttempted,false);
  assert.equal(f.sent.length,1);
  assert.equal(f.sent[0].to,"recipient@example.invalid");
  assert.equal(f.sent[0].idempotencyKey,key("INITIAL"));
  assert.equal(f.emailLogs.length,1);
  assert.equal(f.events.length,2);
  assert.equal(f.records.size,1);
  assert.equal(f.grant.recipientUserId,"recipient-1");
  const {idempotencyKey, ...sent} = f.sent[0];
  const sealed = f.events[0].payload.correspondence;
  assert.equal(f.events[0].eventType, "PROFILE_ACCESS_NOTICE_CORRESPONDENCE_SEALED");
  const keyBytes = Buffer.from(hkdfSync("sha256", process.env.LOG_SECRET, "", "axpt-profile-access-notice-v1", 32));
  const decipher = createDecipheriv("aes-256-gcm", keyBytes, Buffer.from(sealed.iv, "base64"));
  decipher.setAAD(Buffer.from(idempotencyKey));
  decipher.setAuthTag(Buffer.from(sealed.tag, "base64"));
  const evidence = JSON.parse(Buffer.concat([decipher.update(Buffer.from(sealed.ciphertext, "base64")), decipher.final()]));
  assert.deepEqual(evidence, sent);
  assert.equal(sent.subject, draft.subject);
  assert.ok(sent.html.includes("A &lt; B &amp; C<br>Second paragraph"));
  assert.ok(sent.text.includes("A < B & C\nSecond paragraph"));
  assert.ok(sent.html.includes("Operator<br>French-Ward"));
  assert.ok(sent.text.includes("Operator\nFrench-Ward"));
  assert.ok(sent.html.includes(PROFILE_ACCESS_URL));
  assert.ok(sent.text.includes(PROFILE_ACCESS_URL));
  assert.equal(f.emailLogs[0].subject, defaultProfileNoticeDraft.subject);
  assert.ok(!JSON.stringify(f.emailLogs).includes(sent.subject));
  console.log("✓ Preview fields, provider payload and sealed evidence match");


  const replay=await f.call();
  assert.equal(replay.alreadyAttempted,true);
  assert.equal(f.sent.length,1);
  assert.equal(f.events.length,2);

  const resend=await f.call(key("RESEND"));
  assert.equal(resend.status,"ACCEPTED");
  assert.equal(f.sent.length,2);
  assert.equal(f.events.length,4);
  console.log("✓ Acceptance, audit, idempotent replay, and explicit resend");
}

for (const [name,options] of [
  ["pending",{request:{status:"PENDING"}}],
  ["revoked",{grant:{revokedAt:new Date(now)}}],
  ["expired",{grant:{expiresAt:new Date(now.getTime()-1000)}}],
  ["wrong scope",{grant:{scope:"LOI_INTAKE_ACCESS"}}],
  ["wrong edition",{request:{resourceVersion:profile.version+1}}],
  ["mismatched recipient",{grant:{recipientEmail:"other@example.invalid"}}]
]) {
  const f=fixture(options);
  await assert.rejects(f.call(),/PROFILE_NOTICE_GRANT_UNAVAILABLE/);
  assert.equal(f.sent.length,0);
  assert.equal(f.records.size,0);
}
console.log("✓ Pending, revoked, expired, mismatched scope/edition/identity denied");

{
  const f=fixture({provider:"reject"});
  const result=await f.call();
  assert.equal(result.status,"FAILED");
  assert.equal(f.emailLogs[0].status,"FAILED");
  assert.equal((await f.call()).alreadyAttempted,true);
  assert.equal(f.sent.length,1);
}
{
  const f=fixture({provider:"throw"});
  const result=await f.call();
  assert.equal(result.status,"DELIVERY_UNKNOWN");
  assert.equal(f.emailLogs[0].status,"DELIVERY_UNKNOWN");
  assert.equal((await f.call()).alreadyAttempted,true);
  assert.equal(f.sent.length,1);
}
console.log("✓ Rejected and uncertain provider outcomes recorded without retry");

{
  const f=fixture({provider:"throw"});
  assert.equal((await f.call()).status,"DELIVERY_UNKNOWN");
  await assert.rejects(
    f.call(key("COMPETING")),
    /PROFILE_NOTICE_UNRESOLVED_ATTEMPT/
  );
  assert.equal(f.sent.length,1);
  assert.equal(f.records.size,1);
  console.log("✓ Different-key attempt blocked while outcome unresolved");
}
{
  const f=fixture();
  let release;
  const pending = new Promise(resolve=>{release=resolve;});
  const originalCreate=f.call;
  // Simulate an unresolved database claim before provider completion.
  const first=f.call(key("FIRST"));
  // Existing normal mock sender may finish immediately; create an explicit
  // unresolved claim to test the persistence invariant independently.
  await first;
  const record=f.records.get(key("FIRST"));
  record.status="SENDING";
  await assert.rejects(
    f.call(key("SECOND")),
    /PROFILE_NOTICE_UNRESOLVED_ATTEMPT/
  );
  assert.equal(f.sent.length,1);
  release();
  await pending;
  console.log("✓ Distinct keys cannot bypass a SENDING claim");
}

{
  const f=fixture({revokeAfterClaim:true});
  const result=await f.call(key("REVOKED-AFTER-CLAIM"));

  assert.equal(result.status,"BLOCKED");
  assert.equal(f.sent.length,0);
  assert.equal(f.records.size,1);
  assert.equal(f.emailLogs.length,0);
  assert.equal(f.events.length,2);
  assert.equal(
    f.records.get(key("REVOKED-AFTER-CLAIM")).status,
    "BLOCKED"
  );
  assert.equal(
    f.events.at(-1).eventType,
    "PROFILE_ACCESS_NOTICE_DISPATCH_BLOCKED"
  );

  console.log("✓ Post-claim revocation blocks provider dispatch");
  console.log("✓ Blocked claim closed and audited without an email log");
}

console.log("PROFILE_NOTICE_DELIVERY_SMOKE_OK");
console.log("No database mutation or real email delivery");
