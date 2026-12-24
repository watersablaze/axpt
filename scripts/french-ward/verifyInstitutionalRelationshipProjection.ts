import assert from "node:assert/strict";
import {
  projectInstitutionalRelationship,
  type InstitutionalRelationshipProjectionInput,
} from "../../src/domains/institutions/french-ward/commercial/loe/institutionalRelationshipProjection";

import type {
  InstitutionalRelationshipProperties,
} from "../../app/chambers/komaas/manifesto/InstitutionalRelationship";

const base: InstitutionalRelationshipProjectionInput = {
  institution: "Synthetic Cooperative",
  membershipStanding: null,
  institutionalQualification: null,
  representative: null,
  foundationalRecognition: null,
  expressions: null,
  correspondence: null,
  commercialPreparation: null,
  chamberStanding: null,
};

const unavailable: InstitutionalRelationshipProperties =
  projectInstitutionalRelationship(base);

assert.deepEqual(unavailable, base);
console.log("PASS_UNAVAILABLE_PROPERTIES_PRESERVED");

const empty = projectInstitutionalRelationship({
  ...base,
  expressions: [],
  correspondence: [],
  commercialPreparation: [],
});

assert.deepEqual(empty.expressions, []);
assert.deepEqual(empty.correspondence, []);
assert.deepEqual(empty.commercialPreparation, []);
assert.equal(unavailable.expressions, null);
console.log("PASS_EMPTY_AND_UNAVAILABLE_DISTINCT");

const receipt = {
  reference: "SYNTHETIC-001",
  standing: "Received for review",
  submittedBy: "Historical Representative",
};

const received = projectInstitutionalRelationship({
  ...base,
  expressions: [receipt],
});

assert.equal(received.membershipStanding, null);
assert.equal(received.institutionalQualification, null);
assert.equal(received.representative, null);
assert.equal(received.chamberStanding, null);
console.log("PASS_RECEIPT_DOES_NOT_IMPLY_STANDING");

const represented = projectInstitutionalRelationship({
  ...base,
  representative: {
    name: "Current Representative",
    capacity: "Synthetic capacity",
  },
  expressions: [receipt],
});

assert.equal(
  represented.representative?.name,
  "Current Representative",
);
assert.equal(
  represented.expressions?.[0].submittedBy,
  "Historical Representative",
);
console.log("PASS_HISTORICAL_ATTRIBUTION_DISTINCT");

const acknowledged = projectInstitutionalRelationship({
  ...base,
  foundationalRecognition: {
    edition: "Edition 01",
    acknowledged: 9,
  },
});

assert.equal(
  acknowledged.foundationalRecognition?.acknowledged,
  9,
);
assert.equal(acknowledged.membershipStanding, null);
assert.equal(acknowledged.chamberStanding, null);
console.log("PASS_ACKNOWLEDGEMENT_DOES_NOT_IMPLY_AUTHORITY");

const member = projectInstitutionalRelationship({
  ...base,
  membershipStanding: "Synthetic active membership",
});

assert.equal(member.institutionalQualification, null);
assert.equal(member.chamberStanding, null);
console.log("PASS_MEMBERSHIP_AND_QUALIFICATION_DISTINCT");

for (const standing of [
  null, "dormant", "qualification", "activated",
] as const) {
  const result = projectInstitutionalRelationship({
    ...base,
    chamberStanding: standing,
  });
  assert.equal(result.chamberStanding, standing);
}
console.log("PASS_SUPPLIED_CHAMBER_STANDING_PRESERVED");

const source = {
  ...base,
  expressions: [{
    ...receipt,
    privateInternalNote: "SYNTHETIC_INTERNAL_ONLY",
  }],
  privateInternalNote: "SYNTHETIC_INTERNAL_ONLY",
};

const projected = projectInstitutionalRelationship(source);

assert.equal(
  Object.hasOwn(projected, "privateInternalNote"),
  false,
);
assert.equal(
  Object.hasOwn(
    projected.expressions![0],
    "privateInternalNote",
  ),
  false,
);
assert.notEqual(projected.expressions, source.expressions);
assert.notEqual(
  projected.expressions![0],
  source.expressions[0],
);
console.log("PASS_EXPLICIT_PRESENTATION_FIELD_PROJECTION");

console.log("PROJECTION_ASSERTION_GROUPS=8/8");
