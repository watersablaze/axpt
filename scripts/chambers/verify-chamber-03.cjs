const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const dir = "src/domains/institutions/french-ward/commercial/loe/";

function load(file, deps = {}) {
  const js = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const module = { exports: {} };
  new Function("exports", "require", "module", js)(module.exports, key => deps[key] ?? require(key), module);
  return module.exports;
}
const { isCoordinationReturnPath } = load("src/domains/auth/coordinationReturnPath.ts");
assert.equal(isCoordinationReturnPath("/chambers/komaas"), true);
assert.equal(isCoordinationReturnPath("/french-ward/loe-intake/LOE-aabbccdd-1234-1234-1234-0123456789ab"), true);
for (const path of ["//example.invalid/chambers/komaas", "/chambers/komaas/extra", "/french-ward/loe-intake/invalid"]) {
  assert.equal(isCoordinationReturnPath(path), false);
}
const mail = load(dir + "loeCorrespondence.ts", {
  "../../../../instruments/atelier/correspondence": load("src/domains/instruments/atelier/correspondence.ts"),
});
const draft = mail.parseLoeDraft({ ...mail.defaultLoeDraft, signature: "Synthetic officer\nFrench-Ward" });
assert.throws(() => mail.parseLoeDraft({ ...draft, subject: "Header\nInjection" }));
assert.match(mail.loeCorrespondence(draft).text, /\[Private credential added at issuance\]/);
assert.match(mail.loeCorrespondence(draft, { url: "https://example.invalid/loe", credential: "synthetic-private" }).text, /synthetic-private/);

const events = [], parties = [], members = [], evidence = [];
const tx = {
  $queryRaw: async () => [{id:"officer"}],
  session: { findFirst: async () => ({id:"session"}) },
  institutionalCoordinationBinding: { findFirst: async () => ({id:"binding",instrumentId:"instrument"}) },
  frenchWardGoverningOfficer: { findUnique: async () => ({reference:"FW-GOV-002",status:"ACTIVE",endedAt:null,recognizedAt:new Date(0)}) },
  instrumentParty: {
    findFirst: async () => ({id:"existing-governance-party"}),
    findMany: async () => parties,
    create: async ({data}) => { const row = {id:"fresh-party",...data}; parties.push(row); return row; },
  },
  domainEvent: {
    create: async ({ data }) => { const row = {id:"admission",...data}; events.push(row); return row; },
    findFirst: async ({where}) => events.find(row => row.eventType === where.eventType && (!where.id || row.id === where.id) &&
      (!where.payload || row.payload.preparationId === where.payload.equals)),
  },
  institutionalCoordinationMember: {
    findFirst: async ({where}) => members.find(row => row.institutionPartyId === where.institutionPartyId),
    create: async ({data}) => { const row = {id:"fresh-member",...data}; members.push(row); return row; },
  },
};
process.env.KOMAAS_SHARED_COORDINATION_BINDING_REFERENCE = "synthetic";
const actor = { userId:"officer", email:"officer@example.invalid", sessionId:"session" };
const scope = { id:"binding", instrumentId:"instrument" };
let canOriginate = false;
const admission = load(dir + "komaasCommercialIntroductions.ts", {
  "server-only": {},
  "next/navigation": { notFound: () => { throw Error("Not authorized"); } },
  "@/domains/auth/getPrincipal": { getPrincipal: async () => actor },
  "@/lib/auth/session": { getSessionFromCookie: async () => ({...actor,persistedSessionId:"session"}) },
  "@/infrastructure/db/prisma": { prisma: { $transaction: callback => callback(tx) } },
  "../../../../instruments/access/komaasFoundationalParticipation": { KOMAAS_FOUNDATIONAL: { reference:"synthetic", recipients:{komana:{id:"komana"}} } },
  "../../../../instruments/access/komaasRoyalIntroductions": { canCoordinateRoyalIntroductions: async () => false },
  "../../governance/resolveFrenchWardActionAuthorityWithClient": { FRENCH_WARD_ACTION:{ REVIEW_LOE_NOMINATION:"review" }, resolveFrenchWardActionAuthorityWithClient: async () => ({allowed:true}) },
  "./resolveFrenchWardDirectLoeScope": { resolveFrenchWardDirectLoeScope: async () => canOriginate ? scope : null },
  "./loeApplicationContract": { KOMAAS_COMMERCIAL_INTRODUCTION_STREAM:"synthetic" },
  "../../../../instruments/commands/recordInstrumentEvidenceWithClient": { recordInstrumentEvidenceWithClient: async data => {
    const row = { id:"fresh-evidence", subjectId:data.subjectId, hash:data.contentHash };
    evidence.push(row);
    return { evidence:row };
  } },
});
function form(values) {
  const form = new FormData();
  for (const [key,value] of Object.entries(values)) form.set(key,value);
  return form;
}
(async () => {
  const preparation = form({name:"Synthetic New Relationship Pty Ltd",jurisdiction:"Synthetic",context:"Source-linked qualification"});
  await assert.rejects(admission.prepareCommercialIntroduction(preparation, true), /Not authorized/);
  canOriginate = true;
  const id = await admission.prepareCommercialIntroduction(preparation, true);
  const input = form({preparationId:id,partySelection:"CREATE_NEW",evidenceType:"ATTESTATION",
    evidenceTitle:"Synthetic attestation",evidenceOriginator:"Synthetic officer",evidenceDate:"2026-01-01",evidenceContent:"Synthetic qualification evidence"});
  const member = await admission.admitCommercialIntroduction(input);
  assert.equal(member.memberId, members[0].id);
  assert.equal(members[0].evidenceId, evidence[0].id);
  assert.equal(events[1].payload.memberId, member.memberId);
  assert.equal(parties[0].displayName, "Synthetic New Relationship Pty Ltd");
  await assert.rejects(admission.admitCommercialIntroduction(input), /ALREADY_ADMITTED/);
  console.log("PASS return paths, safe correspondence preview, and fresh preparation-to-admission persistence contracts (synthetic delegates)");
})().catch(error => { console.error(error); process.exitCode = 1; });

const transport = load("src/domains/instruments/atelier/correspondenceTransport.ts");
const custody = load(dir + "loeCorrespondenceCustody.ts", {
  "../../../../instruments/atelier/correspondenceTransport": transport,
  "./loeCorrespondence": mail,
});

async function verifyDeliveryRecovery() {
  process.env.FW_LOE_EMAIL_DELIVERY_ENABLED = "true";
  process.env.RESEND_API_KEY = "fixture-only";
  process.env.LOG_SECRET = "synthetic-key-for-regression";
  const prefix = "@/domains/institutions/french-ward/commercial/loe/";
  const receipt = { reference: "LOE-aabbccdd-1234-1234-1234-0123456789ab", invitationId: "invitation",
    nominationId: "nomination", recipientEmail: "recipient@example.invalid", credential: "fixture-private" };
  const calls = [];
  let issued;
  const prisma = { frenchWardLoeEvent: {
    findUnique: async () => issued,
    create: async ({ data }) => assert.equal(JSON.stringify(data).includes(receipt.credential), false),
  } };
  const { POST } = load("app/api/french-ward/home/actions/review-loe/route.ts", {
    [prefix + "loeCorrespondence"]: mail,
    [prefix + "loeCorrespondenceCustody"]: custody,
    [prefix + "loeRuntimeBoundary"]: { isLoeRuntimeEnabled: () => true },
    [prefix + "loeApplicationContract"]: { parseReviewIntent: value => value },
    [prefix + "reviewAndIssueLoeInvitationWithClient"]: {
      reviewAndIssueLoeInvitationWithClient: async ({ correspondence }) => {
        issued = { metadata: { sealedCorrespondence: custody.sealLoeDraft(correspondence, receipt.invitationId) } };
        return receipt;
      },
    },
    [prefix + "recoverLoeInvitationDeliveryWithClient"]: { recoverLoeInvitationDeliveryWithClient: async () => receipt },
    "@/domains/auth/isSameOriginMutation": { isSameOriginMutation: () => true },
    "@/domains/auth/getPrincipal": { getPrincipal: async () => ({ userId: "officer", sessionId: "session" }) },
    "@/lib/auth/session": { getSessionFromCookie: async () => ({ userId: "officer", persistedSessionId: "session" }) },
    "@/infrastructure/db/prisma": { prisma },
    "@/infrastructure/email/client": { resend: { emails: { send: async (...args) => {
      calls.push(args);
      return { data: { id: "captured" } };
    } } } },
  });
  const post = body => POST(new Request("https://example.invalid/review", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  }));
  const request = { decision: "APPROVE_AND_ISSUE", nominationId: "nomination", correspondence: draft };
  assert.equal((await post({ ...request, confirmed: false })).status, 400);
  assert.equal(issued, undefined);
  assert.equal(calls.length, 0);
  const sent = await post({ ...request, confirmed: true });
  assert.equal(sent.status, 201);
  assert.equal((await sent.text()).includes(receipt.credential), false);
  assert.equal(JSON.stringify(issued).includes(receipt.credential), false);
  const retry = { decision: "RETRY_DELIVERY", reference: receipt.reference };
  assert.equal((await post(retry)).status, 200);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1], calls[0]);
  const secret = process.env.LOG_SECRET;
  assert.equal(JSON.stringify(issued).includes(draft.signature), false);
  assert.throws(() => custody.recoverLoeDraft(issued.metadata, "different-invitation"));
  assert.deepEqual(custody.recoverLoeDraft({ correspondence: draft }, receipt.invitationId), draft);
  assert.equal(custody.recoverLoeDraft({}, receipt.invitationId), undefined);
  assert.throws(() => custody.recoverLoeDraft({ sealedCorrespondence: {}, correspondence: draft }, receipt.invitationId));
  process.env.LOG_SECRET = "wrong-key";
  assert.equal((await (await post(retry)).json()).delivery, "UNKNOWN");
  delete process.env.LOG_SECRET;
  assert.equal((await post({ ...request, confirmed: true })).status, 503);
  assert.equal((await post(retry)).status, 503);
  process.env.LOG_SECRET = secret;
  issued = null;
  assert.equal((await (await post(retry)).json()).delivery, "UNKNOWN");
  assert.equal(calls.length, 2);
  console.log("PASS issuance confirmation, credential isolation and exact-message recovery (synthetic provider)");
}

verifyDeliveryRecovery().catch(error => { console.error(error); process.exitCode = 1; });
