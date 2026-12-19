import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { claimLoeSubmissionNotice, resolveEcnLoeNotificationRecipient } from "../../src/domains/institutions/french-ward/commercial/loe/resolveEcnLoeNotificationRecipient";
import { defaultLoeDraft, loeCorrespondence, openThresholdCorrespondence, openThresholdDraft } from "../../src/domains/institutions/french-ward/commercial/loe/loeCorrespondence";

test("Open Threshold keeps the two invitation factors and escapes personalized HTML", () => {
  const invitation = { url: "https://www.axpt.io/french-ward/loe-intake/test", credential: "private-credential" };
  const draft = { ...openThresholdDraft, salutation: "Dear <Representative>," };
  const result = openThresholdCorrespondence(draft, invitation);
  assert.match(result.html, /The Open Threshold/);
  assert.match(result.html, /Dear &lt;Representative&gt;,/);
  assert.doesNotMatch(result.html, /<Representative>/);
  assert.ok(result.text.includes(invitation.url) && result.text.includes(invitation.credential));
  assert.ok(result.html.includes(invitation.url) && result.html.includes(invitation.credential));
  const standalone = loeCorrespondence(defaultLoeDraft, invitation);
  assert.doesNotMatch(standalone.text, /The Open Threshold/);
});

test("submission triggers notices after the committed acceptance, outside receipt lookup", () => {
  const route = readFileSync("app/api/french-ward/loe/[reference]/submit/route.ts", "utf8");
  const lookup = route.indexOf("if (checkReceipt === true)");
  const accept = route.indexOf("await submitLoeExpressionWithClient");
  const send = route.indexOf("await sendLoeSubmissionNotices");
  assert.ok(lookup > 0 && lookup < accept && accept < send);
  assert.match(route, /if \(receipt\.manifestoPathway\) await sendLoeSubmissionNotices\(receipt\)\.catch/);
  const notices = readFileSync("src/domains/institutions/french-ward/commercial/loe/sendLoeSubmissionNotices.ts", "utf8");
  assert.doesNotMatch(notices, /REVIEW_LOE_SUBMISSION|issuedByUserId|governingOfficer/);
  assert.match(notices, /parseManifestoBinding\(declaration.manifesto\)/);
  assert.match(notices, /resolveEcnLoeNotificationRecipient\([\s\S]*FW_ECN_LOE_NOTIFICATION_USER_ID[\s\S]*if \(!officer\) return;[\s\S]*await send\("officer", officer.userId, officer.email/);
  assert.ok(notices.indexOf("await claimLoeSubmissionNotice") < notices.indexOf("await resend.emails.send"));
  assert.match(notices, /https:\/\/www\.axpt\.io\/french-ward\/home/);
  const authority = readFileSync("src/domains/institutions/french-ward/governance/resolveFrenchWardActionAuthorityWithClient.ts", "utf8");
  assert.match(authority, /if \(action === FRENCH_WARD_ACTION.REVIEW_LOE_SUBMISSION\) \{[\s\S]*?allowed: false/);
  assert.match(notices, /idempotencyKey: key/);
});

test("initial notification resolves only the pinned active FW-GOV-002 identity", async () => {
  const now = new Date("2026-12-18T12:00:00Z");
  const row = {
    reference: "FW-GOV-002", userId: "synthetic-jamal", status: "ACTIVE",
    endedAt: null as Date | null, recognizedAt: new Date("2026-01-01T00:00:00Z"),
    user: { id: "synthetic-jamal", email: "jamal@example.invalid" },
  };
  let current: typeof row | null = row;
  let reads = 0;
  const client = { frenchWardGoverningOfficer: { async findFirst(args: any) {
    reads++;
    assert.equal(args.where.reference, "FW-GOV-002");
    assert.equal(args.where.status, "ACTIVE");
    assert.equal(args.where.endedAt, null);
    assert.equal(args.where.recognizedAt.lte, now);
    return current;
  } } } as unknown as Parameters<typeof resolveEcnLoeNotificationRecipient>[0];
  assert.equal(await resolveEcnLoeNotificationRecipient(client, undefined, now), null);
  assert.equal(await resolveEcnLoeNotificationRecipient(client, " synthetic-jamal", now), null);
  assert.equal(reads, 0);
  assert.deepEqual(await resolveEcnLoeNotificationRecipient(client, "synthetic-jamal", now),
    { userId: "synthetic-jamal", email: "jamal@example.invalid" });
  assert.equal(await resolveEcnLoeNotificationRecipient(client, "synthetic-bobby", now), null);
  for (const changes of [
    { reference: "FW-GOV-001" }, { status: "INACTIVE" }, { endedAt: now },
    { recognizedAt: new Date("2027-01-01") },
    { user: { id: "synthetic-other", email: "other@example.invalid" } },
    { user: { id: "synthetic-jamal", email: "" } },
  ]) {
    current = { ...row, ...changes };
    assert.equal(await resolveEcnLoeNotificationRecipient(client, "synthetic-jamal", now), null);
  }
  current = null;
  assert.equal(await resolveEcnLoeNotificationRecipient(client, "synthetic-jamal", now), null);
});

test("duplicate dispatch claims are denied independently for each audience", async () => {
  const events = new Set<string>();
  const client = { frenchWardLoeEvent: {
    async findUnique(args: any) { return events.has(args.where.eventKey) ? { id: "existing" } : null; },
    async create(args: any) {
      const key = args.data.eventKey;
      if (events.has(key)) throw Object.assign(new Error("duplicate"), { code: "P2002" });
      events.add(key);
      return { id: "created" };
    },
  } } as unknown as Parameters<typeof claimLoeSubmissionNotice>[0];
  const input = { key: "synthetic-notice-officer", invitationId: "inv", nominationId: "nom",
    actorUserId: "recipient", targetUserId: "synthetic-jamal", audience: "officer" as const };
  const result = await Promise.all([claimLoeSubmissionNotice(client, input), claimLoeSubmissionNotice(client, input)]);
  assert.equal(result.filter(Boolean).length, 1);
  assert.equal(await claimLoeSubmissionNotice(client, input), false);
  assert.equal(await claimLoeSubmissionNotice(client, { ...input, key: "synthetic-notice-recipient", audience: "recipient" }), true);
  events.add("historical-notice");
  assert.equal(await claimLoeSubmissionNotice(client, { ...input, key: "historical-notice" }), false);
});
