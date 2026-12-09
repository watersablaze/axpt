import assert from "node:assert/strict";
import { test } from "node:test";
import { projectRoomLibrary, orderRoomLibrary } from "./projectRoomLibrary.ts";
const a = { position: 2, publication: { kind: "instrument-edition", versionId: "a".repeat(24) } };
const b = { position: 1, publication: { kind: "canonical-release", releaseId: "b".repeat(24), revisionDigest: "f".repeat(64) } };
test("denied Room access never loads the manifest", async () => {
  assert.equal(await projectRoomLibrary(async () => null, async () => assert.fail(), async () => assert.fail()), null);
});
test("pins are unique, ordered, and must name an immutable revision", () => {
  assert.deepEqual(orderRoomLibrary([a, b]), [b, a]);
  assert.throws(() => orderRoomLibrary([a, { ...a, position: 1 }]));
  assert.throws(() => orderRoomLibrary([a, { ...b, position: 2 }]));
  assert.throws(() => orderRoomLibrary([{ ...b, publication: { ...b.publication, revisionDigest: "" } }]));
});
test("only authorized exact entries contribute recipient-facing fields", async () => {
  const checked: unknown[] = [];
  const result = await projectRoomLibrary(async () => "reviewer", async () => [a, b], async (pin, recipient) => {
    assert.equal(recipient, "reviewer");
    checked.push(pin);
    if (pin.kind === "canonical-release") return null;
    return { title: "Document", reference: "FT-1", edition: "01", readerPath: "/instruments/review/fixture/1", privateLocator: "never expose" };
  });
  assert.deepEqual(checked, [b.publication, a.publication]);
  assert.deepEqual(result, [{ title: "Document", reference: "FT-1", edition: "01", readerPath: "/instruments/review/fixture/1" }]);
});
test("an adapter cannot project a storage URL or protocol-relative URL", async () => {
  for (const readerPath of ["//files.example/internal", "https://files.example/internal"]) {
    await assert.rejects(projectRoomLibrary(async () => "reviewer", async () => [a], async () => ({
      title: "Document", reference: "FT-1", edition: "01", readerPath,
    })), /Invalid canonical reader path/);
  }
});
