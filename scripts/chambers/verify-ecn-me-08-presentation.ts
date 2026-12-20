import assert from "node:assert/strict";
import { test } from "node:test";
import {
  institutionalExpressionCorrespondence, openThresholdCorrespondence, openThresholdDraft,
  recipientExpressionCorrespondence,
} from "../../src/domains/institutions/french-ward/commercial/loe/loeCorrespondence";

test("styled preview escapes personalized text and contains no issuance credentials", () => {
  const draft = { ...openThresholdDraft, salutation: "Dear <Representative>," };
  const preview = openThresholdCorrespondence(draft);
  assert.match(preview.html, /Dear &lt;Representative&gt;,/);
  assert.doesNotMatch(preview.html, /href=/);
  assert.match(preview.html, /src="\/eco-nommo\/custodial-passage\.png"/);
  assert.match(preview.text, /Private credential added at issuance/);
  const invitation = openThresholdCorrespondence(draft, {
    url: "https://www.axpt.io/french-ward/loe-intake/example", credential: "synthetic-private-credential",
  });
  assert.match(invitation.html, /href="https:\/\/www\.axpt\.io\/french-ward\/loe-intake\/example"/);
  assert.match(invitation.text, /synthetic-private-credential/);
  assert.match(invitation.html, /src="https:\/\/www\.axpt\.io\/eco-nommo\/custodial-passage\.png"/);
  assert.doesNotMatch(invitation.html, /href="[^"]*synthetic-private-credential/);
});

test("recipient and officer notices retain separate disclosure boundaries", () => {
  const reference = "LOE-SUB-<exact-reference>";
  const recipient = recipientExpressionCorrespondence(reference);
  const officer = institutionalExpressionCorrespondence();
  assert.ok(recipient.text.includes(reference));
  assert.match(recipient.html, /LOE-SUB-&lt;exact-reference&gt;/);
  assert.match(officer.html, /axpt.io\/french-ward\/home\?module=loe/);
  assert.doesNotMatch(officer.text + officer.html, /exact-reference|credential|pricing|banking/i);
  assert.notEqual(recipient.subject, officer.subject);
});
