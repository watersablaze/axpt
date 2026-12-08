const assert = require("node:assert/strict");
const { createDecipheriv, hkdfSync } = require("node:crypto");
const fs = require("node:fs");
const ts = require("typescript");

function load(path, deps = {}) {
  const { outputText } = ts.transpileModule(fs.readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const module = { exports: {} };
  new Function("exports", "require", "module", outputText)(module.exports, name => deps[name] ?? require(name), module);
  return module.exports;
}

const root = "src/domains/instruments/";
const template = load(root + "access/komaasInvitationEmail.ts", {
  "../atelier/correspondence": load(root + "atelier/correspondence.ts"),
});
const transport = load(root + "atelier/correspondenceTransport.ts");
process.env.LOG_SECRET = "synthetic-test-key";
process.env.RESEND_API_KEY = "synthetic-unused";
process.env.FRENCH_WARD_EMAIL_FROM = "fixture@example.invalid";
assert.equal(template.defaultChamberDraft("komana").signature, "AXPT Executive Coordination");
assert.equal(template.defaultChamberDraft("jamal").signature, "AXPT Executive Coordination");
const draft = { ...template.defaultChamberDraft("komana"), signature: 'Example & Partners\n<Executive> "Office"' };
for (const signature of [" ", "x".repeat(301)]) {
  assert.throws(() => template.parseChamberDraft({ ...draft, signature }));
}
const preview = template.renderChamberInvitation(draft);
assert.match(preview.html, /Example &amp; Partners<br>&lt;Executive&gt; &quot;Office&quot;/);
assert.ok(preview.text.includes(draft.closing + "\n" + draft.signature));
for (const format of [preview.text, preview.html]) {
  assert.match(format, /Institutional partnership · Komaas Group of Companies and French-Ward, Inc\./);
  assert.match(format, /Powered by /);
}
assert.throws(() => template.renderChamberInvitation({ ...draft, subject: "Header\nInjection" }));
assert.match(template.renderChamberInvitation({ ...draft, message: "<script>fixture</script>" }).html, /&lt;script&gt;/);
assert.match(template.renderChamberInvitation(draft).text, /https:\/\/www.axpt.io\/login\?next=%2Fchambers%2Fkomaas/);
assert.notEqual(draft.salutation, template.defaultChamberDraft("jamal").salutation);

const events = new Map();
let queue = Promise.resolve();
let current = "invite";
let expired = false;
let sends = 0;
let fail = false;
const tx = {
  $queryRaw: async () => [{ email: "participant@example.invalid" }],
  session: { findFirst: async () => ({ id: "session" }) },
  domainEvent: {
    findUnique: async ({ where }) => events.get(where.id) ?? {
      invite: { payload: { expiresAt: expired ? "2000-01-01" : "2099-01-01" } },
    }[where.id] ?? null,
    create: async ({ data }) => { assert.equal(events.has(data.id), false); events.set(data.id, data); },
    update: async ({ where, data }) => Object.assign(events.get(where.id), data),
    updateMany: async ({ where, data }) => {
      const event = events.get(where.id);
      if (event?.eventType === where.eventType) Object.assign(event, data);
    },
  },
};
const subject = load(root + "access/dispatchKomaasInvitation.ts", {
  "@/infrastructure/db/prisma": { prisma: { domainEvent: tx.domainEvent, $transaction(fn) {
    const transaction = queue.then(() => fn(tx));
    queue = transaction.catch(() => {});
    return transaction;
  } } },
  "@/infrastructure/email/client": { resend: { emails: { send: async (mail, options) => {
    sends++;
    assert.equal(mail.to, "participant@example.invalid");
    assert.match(options.idempotencyKey, /^komaas-invitation-/);
    const claim = events.get(options.idempotencyKey);
    assert.equal(claim.eventType, "IN_PROGRESS");
    const { iv, tag, ciphertext } = claim.payload.sealed;
    const key = Buffer.from(hkdfSync("sha256", process.env.LOG_SECRET, "", "axpt-komaas-correspondence-v1", 32));
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"));
    decipher.setAAD(Buffer.from(options.idempotencyKey));
    decipher.setAuthTag(Buffer.from(tag, "base64"));
    const stored = JSON.parse(Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64")), decipher.final()]).toString("utf8"));
    assert.deepEqual(stored, mail);
    assert.equal(mail.html, preview.html);
    assert.equal(mail.text, preview.text);
    if (fail) throw Error("synthetic indeterminate result");
    return { data: { id: "synthetic-provider" } };
  } } } },
  "../atelier/correspondenceTransport": transport,
  "./komaasInvitationEmail": template,
  "./komaasFoundationalParticipation": {
    KOMAAS_FOUNDATIONAL: { recipients: { komana: { id: "fixture", email: "participant@example.invalid" } } },
    resolveKomaasFoundationalParticipation: async () => ({ stage: current ? "INVITED" : "DENIED", invitationId: current }),
  },
});
const dispatch = (id = "invite", auth = async () => true) =>
  subject.dispatchKomaasInvitation({ userId: "admin", sessionId: "session" }, "komana", id, draft, auth);
(async () => {
  assert.equal((await dispatch("wrong")).standing, "NOT_SENT");
  expired = true;
  assert.equal((await dispatch()).standing, "NOT_SENT");
  expired = false;
  assert.equal((await dispatch(undefined, async () => false)).standing, "STOPPED");
  assert.equal(sends, 0);
  events.clear();
  assert.equal((await dispatch(undefined, async () => { current = null; return true; })).standing, "STOPPED");
  assert.equal(sends, 0);
  events.clear();
  current = "invite";
  const [first, second] = await Promise.all([dispatch(), dispatch()]);
  assert.equal(first.standing, "ACCEPTED");
  assert.equal(second.claimed, false);
  assert.equal(sends, 1);
  assert.equal(await subject.chamberDeliveryStanding("invite"), "ACCEPTED");
  assert.equal(JSON.stringify([...events.values()]).includes(draft.message), false);
  events.clear();
  fail = true;
  assert.equal((await dispatch()).standing, "REVIEW_REQUIRED");
  assert.equal((await dispatch()).claimed, false);
  assert.equal(sends, 2);
  fs.writeFileSync(process.env.CHAMBER_PREVIEW_PATH || "/tmp/komaas-invitation-preview.html", template.renderChamberInvitation(draft).html);
  console.log("PASS draft, canonical entrance, expired/stale/revoked invitation, lost authority, encrypted claim, concurrent duplicate, acceptance and indeterminate delivery");
})().catch(error => { console.error(error); process.exitCode = 1; });
