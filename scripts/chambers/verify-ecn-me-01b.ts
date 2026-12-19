import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { publicationDigest, type NativePayload } from "../../src/domains/instruments/atelier/nativeContent";
import { parseManifestoBinding, readManifestoReception, validManifestoConfirmation, verifiedManifestoManuscript } from "../../src/domains/institutions/french-ward/commercial/loe/manifestoReception";

test("confirmation requires every distinct principle and an explicit final decision", () => {
  const all = [9,8,7,6,5,4,3,2,1];
  assert.equal(validManifestoConfirmation(all, true), true);
  assert.equal(validManifestoConfirmation(all.slice(1), true), false);
  assert.equal(validManifestoConfirmation([...all.slice(1), 8], true), false);
  assert.equal(validManifestoConfirmation(all.map(String), true), false);
  assert.equal(validManifestoConfirmation(all, false), false);
});

test("exact sealed publication, issuance lineage and attributable acknowledgement", async () => {
  const path = process.env.ECN_MANIFESTO_EDITION_PATH;
  assert.ok(path, "Supply the exact Edition 01 manuscript");
  const raw = await readFile(path, "utf8");
  const segments = raw.replace(/\r\n/g, "\n").replace(/^---\n[\s\S]*?\n---\n+/, "").trim().split(/\n\n+/);
  const title = segments.shift()!.slice(2);
  const payload: NativePayload = {
    format: 1, instrumentId: "ecn-instrument", versionId: "ecn-version", reference: "ECN-TEST", edition: 1,
    title, origin: "Isolated qualification", mode: "NATIVE", supportingDocument: null,
    blocks: segments.map(text => text.startsWith("### ") ? { type: "subsection", text: text.slice(4) }
      : text.startsWith("## ") ? { type: "section", text: text.slice(3) }
      : { type: "paragraph", text: /^\*\*[^\n]+\*\*$/.test(text) ? text.slice(2,-2) : text }),
  };
  const binding = parseManifestoBinding({ reference: payload.reference, edition: 1, versionId: payload.versionId, digest: publicationDigest(payload) });
  const at = new Date("2030-01-01");
  const publication = {
    payload, digest: binding.digest, mode: "NATIVE", versionId: binding.versionId, sealedAt: at,
    version: { number: 1, status: "ISSUED", issuedAt: at, instrument: { id: payload.instrumentId, reference: binding.reference } },
  };
  const lineage = { invitationId: "inv", nominationId: "nom", requestId: "req", grantId: "grant",
    recipientUserId: "recipient", institutionPartyId: "institution" };
  const issued = { kind: "ISSUED", invitationId: lineage.invitationId, nominationId: lineage.nominationId,
    metadata: { requestId: lineage.requestId, grantId: lineage.grantId, manifesto: binding } };
  const events = new Map<string, unknown>([["LOE_ISSUED:inv", issued]]);
  const client = {
    instrumentNativePublication: { findUnique: async () => publication },
    frenchWardLoeEvent: { findUnique: async ({ where }: { where: { eventKey: string } }) => events.get(where.eventKey) },
  } as unknown as Parameters<typeof readManifestoReception>[0];
  assert.equal(await verifiedManifestoManuscript(client, binding), raw);
  await assert.rejects(verifiedManifestoManuscript(client, { ...binding, digest: "0".repeat(64) }));
  publication.version.status = "DRAFT";
  await assert.rejects(verifiedManifestoManuscript(client, binding));
  publication.version.status = "ISSUED";
  const entrance = await readManifestoReception(client, lineage, binding);
  assert.equal(entrance.acknowledged, false);
  events.set(entrance.key, { kind: "ECN_MANIFESTO_ACKNOWLEDGED", invitationId: lineage.invitationId,
    nominationId: lineage.nominationId, actorUserId: lineage.recipientUserId, metadata: entrance.evidence });
  assert.equal((await readManifestoReception(client, lineage, binding)).acknowledged, true);
  await assert.rejects(readManifestoReception(client, { ...lineage, recipientUserId: "outsider" }, binding));
  events.delete("LOE_ISSUED:inv");
  await assert.rejects(readManifestoReception(client, lineage, binding));
});
