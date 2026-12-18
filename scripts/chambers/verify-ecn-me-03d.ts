import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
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
  assert.match(notices, /action: "REVIEW_LOE_SUBMISSION"[\s\S]*if \(!authority\.allowed\) return;[\s\S]*await send\("officer"/);
  assert.match(notices, /idempotencyKey: key/);
});
