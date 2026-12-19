const assert = require("node:assert/strict");
const fs = require("node:fs");
const { createHash } = require("node:crypto");
const ts = require("typescript");
const root = "src/domains/institutions/french-ward/commercial/loe/";
function load(name, deps = {}) {
  const source = fs.readFileSync(root + name + ".ts", "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  const obj = { exports: {} };
  new Function("exports", "require", "module", js)(obj.exports, key => deps[key] ?? require(key), obj);
  return obj.exports;
}
const scope = load("resolveFrenchWardDirectLoeScope");
const contract = load("loeApplicationContract");
const now = new Date("2026-12-01T00:00:00Z");
process.env.KOMAAS_SHARED_COORDINATION_BINDING_REFERENCE = "binding-reference";
process.env.FW_LOE_ORIGINATE_AUTHORITY_ID = "origin";
process.env.FW_LOE_SEND_AUTHORITY_ID = "send";
const decision = ["FW_LOE_ORIGINATE_DECISION_V1", "instrument", "origin", "evidence", "FW-GOV-002",
  "jamal", "party", "RESERVED", "ORIGINATE_LOE", "french-ward:loe-intake:v1", 1, "binding", now.toISOString(), null];
const digest = createHash("sha256").update(JSON.stringify(decision)).digest("hex");
process.env.FW_LOE_ORIGINATE_DECISION_SHA256 = digest;
let canonical = true;
let active = true;
let prior = [];
let created = [];
let events = [];
let komaasChecks = 0;
const member = { id: "member", bindingId: "binding", instrumentId: "instrument", state: "ACTIVE", effectiveAt: now, revokedAt: null };
const tx = {
  frenchWardGoverningOfficer: { findFirst: async ({where}) => where.userId === "jamal" ? { id: "officer" } : null },
  institutionalCoordinationBinding: { findFirst: async () => ({id:"binding",instrumentId:"instrument"}) },
  instrumentAuthority: { findFirst: async ({where}) => {
    assert.equal(where.action,"ORIGINATE_LOE");
    assert.equal(where.authorityClass,"RESERVED");
    assert.equal(where.holderParty.is.userId,"jamal");
    return active ? { holderPartyId:"party",effectiveAt:now,expiresAt:null } : null;
  } },
  instrumentEvidence: { findMany: async ({where}) => where.contentHash === digest ? [{id:"evidence"}] : [] },
  user: { findMany: async () => canonical ? [{id:"recipient",email:"recipient@example.invalid"}] : [],
    findUnique: async () => ({email:"recipient@example.invalid"}) },
  session: { findFirst: async () => ({id:"session"}) },
  institutionalCoordinationMember: { findFirst: async ({where}) => {
    assert.equal(where.bindingId,"binding");
    if (where.institutionParty) assert.equal(where.institutionParty.is.role,"COMMERCIAL_PARTICIPANT");
    return where.id === member.id ? member : null;
  } },
  frenchWardLoeNomination: { findMany: async () => prior, create: async ({data}) => {
    created.push(data);
    return {id:"nomination",...data};
  } },
  frenchWardLoeEvent: { create: async ({data}) => { events.push(data); } },
};
const commands = load("nominateLoeRecipientWithClient", {
  "./resolveFrenchWardDirectLoeScope": scope,
  "./loeApplicationContract": contract,
  "./loeRuntimeBoundary": { assertLoeRuntimeEnabled() {}, acquireLoeRowLocksInTransaction: async () => {},
    runLoeOwnedTransaction: async (_client, callback) => callback(tx) },
  "./resolveKomaasLoeNominationScope": { resolveKomaasLoeNominationScope: async (_tx, userId) => {
    komaasChecks++;
    return userId === "komana" ? { id:"binding",instrumentId:"instrument",nominationAuthorityId:"delegated",bindingAuthorityId:"binding-authority" } : null;
  } },
  "./resolveLoeActorAuthorityWithClient": { nominationAuthorityCandidateQuery: args => {
    assert.equal(args.userId,"komana");
    return {id:args.memberId,bindingId:args.bindingId};
  } },
});
const args = { client:{}, userId:"jamal", sessionId:"session", raw:{
  memberId:"member",recipientName:"Synthetic recipient",recipientEmail:"recipient@example.invalid",recipientPosition:"Facilitator",
} };
(async () => {
  process.env.FW_LOE_ORIGINATE_AUTHORITY_ID = "send";
  await assert.rejects(commands.originateFrenchWardLoeWithClient(args), /UNQUALIFIED/);
  process.env.FW_LOE_ORIGINATE_AUTHORITY_ID = "origin";
  active = false;
  await assert.rejects(commands.originateFrenchWardLoeWithClient(args), /UNQUALIFIED/);
  active = true;
  canonical = false;
  await assert.rejects(commands.originateFrenchWardLoeWithClient(args), /CANONICAL_RECIPIENT_MISMATCH/);
  canonical = true;
  await assert.rejects(commands.originateFrenchWardLoeWithClient({...args,raw:{...args.raw,memberId:"unadmitted"}}), /MEMBER_UNQUALIFIED/);
  assert.equal(created.length,0);
  await commands.originateFrenchWardLoeWithClient(args);
  assert.equal(komaasChecks,0);
  assert.equal(created[0].nominatorUserId,"jamal");
  assert.match(created[0].reference,/^LOE-DIRECT-/);
  assert.equal(events[0].metadata.recipientUserId,"recipient");
  assert.equal(events[0].metadata.authorityId,"origin");
  prior = [{...created[0],acceptedSubmission:null,frenchWardLoeInvitationNominationIdBack:[]}];
  await assert.rejects(commands.nominateLoeRecipientWithClient({...args,userId:"komana"}), /ALREADY_OPEN/);
  prior = [];
  await commands.nominateLoeRecipientWithClient({...args,userId:"komana"});
  assert.equal(created[1].nominatorUserId,"komana");
  assert.match(created[1].reference,/^LOE-NOM-/);
  assert.equal(events[1].metadata.authorityId,"delegated");
  process.env.FW_LOE_INVITATION_TTL_SECONDS = "3600";
  let row = { id:"nomination", ...created[0], member: {institutionParty:{displayName:"Synthetic institution"}} };
  let recipientId = "recipient";
  let issuanceAllowed = true;
  const issued = [];
  tx.frenchWardGoverningOfficer.findFirst = async () => ({id:"officer",reference:"FW-GOV-002"});
  tx.user.findMany = async () => [{id:recipientId,email:args.raw.recipientEmail}];
  tx.frenchWardLoeNomination.findFirst = async () => row;
  tx.frenchWardLoeNomination.updateMany = async () => ({count:1});
  tx.frenchWardLoeEvent.findUnique = async () => events[0];
  tx.frenchWardLoeInvitation = {
    count: async () => 0,
    create: async ({data}) => { issued.push(data); },
    updateMany: async () => ({count:1}),
  };
  const issue = load("reviewAndIssueLoeInvitationWithClient", {
    "./resolveFrenchWardDirectLoeScope": scope, "./loeApplicationContract": contract,
    "./loeRuntimeBoundary": { assertLoeRuntimeEnabled() {}, acquireLoeRowLocksInTransaction: async () => {},
      runLoeOwnedTransaction: async (_client, callback) => callback(tx) },
    "./loeInvitationCredential": { deriveLoeInvitationCredential: () => "synthetic" },
    "./loeDeclarationSnapshot": load("loeDeclarationSnapshot"),
    "./loeCorrespondenceCustody": { sealLoeDraft() { throw Error("Unexpected correspondence in authority fixture"); } },
    "./manifestoReception": { parseManifestoBinding() { throw Error("Unexpected Manifesto in standalone fixture"); } },
    "./loeDigest.cjs": require("../../" + root + "loeDigest.cjs"),
    "./resolveLoeActorAuthorityWithClient": { resolveLoeActorAuthorityWithClient: async () => {
      if (!issuanceAllowed) throw Error("ISSUANCE_NOT_AUTHORIZED");
    } },
    "../../../../institutional-access/manageInstitutionalAccessWithClient": { writeLoeAccessProvisioningInTransaction: async () => {} },
    "../../../../institutional-access/consumeInstitutionalAccessWithClient": {},
  }).reviewAndIssueLoeInvitationWithClient;
  const issueArgs = { ...args, client:tx, raw:{nominationId:"nomination",decision:"APPROVE_AND_ISSUE"} };
  recipientId = "different-user";
  await assert.rejects(issue(issueArgs), /ORIGINATION_LINEAGE_UNQUALIFIED/);
  recipientId = "recipient";
  issuanceAllowed = false;
  await assert.rejects(issue(issueArgs), /ISSUANCE_NOT_AUTHORIZED/);
  assert.equal(issued.length,0);
  issuanceAllowed = true;
  await issue(issueArgs);
  assert.equal(issued[0].recipientUserId,"recipient");
  assert.match(issued[0].declarationSnapshot.paragraphs.join(" "), /engage with French-Ward/);
  row = { ...row, ...created[1] };
  active = false;
  await issue(issueArgs);
  assert.match(issued[1].declarationSnapshot.paragraphs.join(" "), /Komaas–French-Ward partnership/);
  console.log("PASS direct issuance preserves identity and SEND gate; Komana issuance independent of direct authority");
  console.log("PASS direct authority, canonical recipient, admitted member, attribution, cross-path duplicate and independent Komana nomination");
})().catch(error => { console.error(error); process.exitCode = 1; });
