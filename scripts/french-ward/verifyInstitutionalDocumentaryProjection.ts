import assert from "node:assert/strict";

import {
  projectAcceptedInstitutionalDocument,
  projectInstitutionalDocumentaryHistory,
} from "../../src/domains/institutions/french-ward/commercial/loe/institutionalDocumentaryProjection";

import {
  projectInstitutionalRelationship,
  type InstitutionalRelationshipProjectionInput,
} from "../../src/domains/institutions/french-ward/commercial/loe/institutionalRelationshipProjection";

const source = {
  reference: "SYNTHETIC-001",
  particulars: {
    legalName: "Synthetic Cooperative",
    representative: "Historical Representative",
    position: "Historical Capacity",
    email: "synthetic@example.invalid",
    mission: "Synthetic confidential particulars",
  },
};

const document =
  projectAcceptedInstitutionalDocument(source);

assert.equal(
  document.submittedBy,
  "Historical Representative (as declared)",
);
console.log("PASS_NATIVE_DECLARED_NAME_CORRESPONDENCE");

assert.equal(document.reference, source.reference);
assert.equal(document.standing, "Received for review");
console.log("PASS_DOCUMENTARY_STANDING_PRESERVED");

assert.deepEqual(
  Object.keys(document).sort(),
  ["reference", "standing", "submittedBy"],
);
assert.equal(
  JSON.stringify(document).includes(
    "synthetic@example.invalid",
  ),
  false,
);
assert.equal(
  JSON.stringify(document).includes(
    "Synthetic confidential particulars",
  ),
  false,
);
console.log("PASS_CONFINED_DOCUMENTARY_DISCLOSURE");

for (const particulars of [
  null,
  undefined,
  [],
  {},
  { representative: "" },
  { representative: "   " },
  { representative: 123 },
  { representative: ["Invalid"] },
  { representative: "x".repeat(501) },
  { representative: "Invalid\nName" },
]) {
  const result = projectAcceptedInstitutionalDocument({
    reference: "SYNTHETIC-UNAVAILABLE",
    particulars,
  });

  assert.equal(
    result.submittedBy,
    "Historical declared name unavailable",
  );
}
console.log("PASS_UNAVAILABLE_ATTRIBUTION_PRESERVED");

const inherited = Object.create({
  representative: "Inherited Name",
});

assert.equal(
  projectAcceptedInstitutionalDocument({
    reference: "SYNTHETIC-INHERITED",
    particulars: inherited,
  }).submittedBy,
  "Historical declared name unavailable",
);
console.log("PASS_OWN_FIELD_CORRESPONDENCE");

assert.equal(
  projectInstitutionalDocumentaryHistory(null),
  null,
);

assert.deepEqual(
  projectInstitutionalDocumentaryHistory([]),
  [],
);
console.log("PASS_UNAVAILABLE_AND_EMPTY_HISTORY_DISTINCT");

const history =
  projectInstitutionalDocumentaryHistory([source]);

const relationship: InstitutionalRelationshipProjectionInput = {
  institution: "Synthetic Cooperative",
  membershipStanding: null,
  institutionalQualification: null,
  representative: {
    name: "Current Representative",
    capacity: "Current Capacity",
  },
  foundationalRecognition: null,
  expressions: history,
  correspondence: null,
  commercialPreparation: null,
  chamberStanding: null,
};

const projected =
  projectInstitutionalRelationship(relationship);

assert.equal(
  projected.representative?.name,
  "Current Representative",
);

assert.equal(
  projected.expressions?.[0].submittedBy,
  "Historical Representative (as declared)",
);

console.log("PASS_CURRENT_AND_HISTORICAL_REPRESENTATION_DISTINCT");

assert.equal(projected.membershipStanding, null);
assert.equal(projected.institutionalQualification, null);
assert.equal(projected.foundationalRecognition, null);
assert.equal(projected.chamberStanding, null);

console.log("PASS_DOCUMENTARY_HISTORY_CONFERS_NO_AUTHORITY");

console.log("DOCUMENTARY_ASSERTION_GROUPS=8/8");
