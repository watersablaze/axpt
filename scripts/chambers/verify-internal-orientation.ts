/** Offline contract assertions only; not a native DB or hosted acceptance. */
import assert from "node:assert/strict";
import { KOMAAS_ORIENTATION_EDITION_01, KOMAAS_ORIENTATION_PATH } from "../../src/domains/institutional-access/komaasOrientationEdition01";
import { institutionalScopeAllowsAction, resolveInstitutionalAccessWithClient } from "../../src/domains/institutional-access/resolveInstitutionalAccessWithClient";
import { isCoordinationReturnPath } from "../../src/domains/auth/coordinationReturnPath";
async function main() {
  const r = KOMAAS_ORIENTATION_EDITION_01;
  assert.equal(r.scope, "SUPPORTING_DOCUMENT_VIEW");
  assert.equal(r.action, "VIEW");
  assert.equal(r.resourceVersion, 1);
  assert.equal(institutionalScopeAllowsAction(r.scope, "SUBMIT_INTAKE"), false);
  assert.equal(institutionalScopeAllowsAction(r.scope, "VIEW_FORM"), false);
  assert.equal(isCoordinationReturnPath(KOMAAS_ORIENTATION_PATH), true);
  for (const path of ["/orientation/komaas/extra", "//evil.example/orientation/komaas", "/orientation/komaas?next=//evil.example"]) {
    assert.equal(isCoordinationReturnPath(path), false);
  }
  assert.equal(isCoordinationReturnPath("/chambers/komaas"), true);
  const identity = { userId: "synthetic-reader", email: "reader@example.test" };
  const now = new Date("2026-12-30T00:00:00Z");
  let called = 0;
  const client = { institutionalAccessGrant: { findFirst: async (query: { where: any }) => {
    called++;
    const w = query.where;
    assert.equal(w.recipientUserId, identity.userId);
    assert.equal(w.recipientEmail, identity.email);
    assert.deepEqual(w.recipient, { email: identity.email });
    assert.equal(w.scope, r.scope);
    assert.equal(w.resourceReference, r.resourceReference);
    assert.equal(w.resourceVersion, r.resourceVersion);
    assert.equal(w.revokedAt, null);
    assert.deepEqual(w.issuedAt, { lte: now });
    assert.deepEqual(w.expiresAt, { gt: now });
    assert.deepEqual(w.request, { status: "APPROVED", requesterEmail: identity.email,
      scope: r.scope, resourceReference: r.resourceReference, resourceVersion: 1 });
    return null;
  } } } as never;
  assert.equal((await resolveInstitutionalAccessWithClient({client, identity, now, ...r})).allowed, false);
  assert.equal(called, 1);
  console.log("PASS_OFFLINE_ORIENTATION_ACCESS_CONTRACT");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
