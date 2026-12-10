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
