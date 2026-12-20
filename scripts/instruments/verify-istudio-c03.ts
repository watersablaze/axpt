import assert from "node:assert/strict";
import { test } from "node:test";
import { draftRecoveryBinding } from "../../src/domains/instruments/atelier/draftRecoveryBinding";
import { headingIds, outlineFor, openRecovery, sealRecovery, type Recovery } from "../../app/admin/instruments/atelier/[id]/compose/draftRecovery";
import { importFormattedText } from "../../app/admin/instruments/atelier/[id]/compose/editorialImport";
import { nativeBlocks } from "../../src/domains/instruments/atelier/nativeBlocks";

const secret = "synthetic-c03-secret-not-a-production-secret";
const actor = { userId: "operator-a", sessionId: "session-a" };
const binding = draftRecoveryBinding(actor, "instrument-a", "edition-a", 4, "a".repeat(64), secret)!;
const draft: Recovery = {
  revision: 4, entries: [
    { id: 0, block: { type: "section", text: "A" } },
    { id: 3, block: { type: "subsection", text: "Sub" } },
    { id: 9, block: { type: "paragraph", text: "" } },
    { id: 2, block: { type: "section", text: "B" } },
    { id: 8, block: { type: "paragraph", text: "Protected synthetic content" } },
  ], editing: 9, mode: "NATIVE", profile: "DOCUMENTARY",
  bulk: "Incomplete import buffer", advanced: "[",
};
test("heading ancestry preserves source order and stable editor identity", () => {
  assert.deepEqual(headingIds(draft.entries), [0, 3, 2]);
  assert.deepEqual(outlineFor(draft.entries).map(entry => [entry.id, entry.ancestors]),
    [[0, []], [3, [0]], [9, [0, 3]], [2, []], [8, [2]]]);
});
test("formatted replacement preserves authored byline and uses existing native validator", () => {
  const text = "# Synthetic heading\nSubtitle: Synthetic subtitle\n\n## Section\n\nParagraph\n\n- item";
  const replaced = nativeBlocks.parse(importFormattedText(text, true));
  assert.deepEqual(replaced[0], { type: "byline", text: "Synthetic heading", subtitle: "Synthetic subtitle" });
  assert.equal(replaced.length, 4);
  assert.equal(importFormattedText(text, false)[0].type, "section");
});
test("authenticated checkpoint recovers invalid in-progress fields without allowing canonical save", async () => {
  const encoded = await sealRecovery(binding, draft, 1000);
  assert(!encoded.includes("Protected synthetic content") && !encoded.includes("Incomplete import buffer") && !encoded.includes(binding.key));
  assert.deepEqual(await openRecovery(binding, encoded, 1001), draft);
  assert.equal(nativeBlocks.safeParse(draft.entries.map(entry => entry.block)).success, false);
  assert.notEqual(await sealRecovery(binding, draft, 1000), encoded, "unique nonces");
});
test("checkpoint fails closed across actor, session, instrument, edition, revision, digest and expiry", async () => {
  const encoded = await sealRecovery(binding, draft, 1000);
  const wrong = [
    draftRecoveryBinding({ ...actor, userId: "operator-b" }, "instrument-a", "edition-a", 4, "a".repeat(64), secret),
    draftRecoveryBinding({ ...actor, sessionId: "session-b" }, "instrument-a", "edition-a", 4, "a".repeat(64), secret),
    draftRecoveryBinding(actor, "instrument-b", "edition-a", 4, "a".repeat(64), secret),
    draftRecoveryBinding(actor, "instrument-a", "edition-b", 4, "a".repeat(64), secret),
    draftRecoveryBinding(actor, "instrument-a", "edition-a", 5, "a".repeat(64), secret),
    draftRecoveryBinding(actor, "instrument-a", "edition-a", 4, "b".repeat(64), secret),
  ];
  for (const scope of wrong) await assert.rejects(openRecovery(scope!, encoded, 1001));
  await assert.rejects(openRecovery(binding, encoded, 1000 + 12 * 60 * 60 * 1000));
  const altered = JSON.parse(encoded);
  altered.ciphertext = (altered.ciphertext[0] === "A" ? "B" : "A") + altered.ciphertext.slice(1);
  await assert.rejects(openRecovery(binding, JSON.stringify(altered), 1001));
  assert.equal(draftRecoveryBinding({ userId: "operator-a" }, "instrument-a", "edition-a", 4, "", secret), undefined);
});
