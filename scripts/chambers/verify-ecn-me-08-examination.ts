import assert from "node:assert/strict";
import { test } from "node:test";
import { projectInstitutionalExpression } from "../../src/domains/institutions/french-ward/commercial/loe/expressionProjection";

test("Institutional examination projects known choices from submitted responses only", () => {
  const particulars = Object.freeze({
    objectives: Object.freeze(["MARKETS", "MARKETS", "CONTINUITY", "OTHER", "bank routing details"]),
    capacity: ["PRODUCER"], classification: "ROUGH", supply: "CONTINUING",
    mission: "price and bank routing details", quantity: "1500", valuation: "USD 300000",
    email: "private@example.invalid", ownership: "private supporting evidence",
  });
  const original = JSON.stringify(particulars);
  assert.deepEqual(projectInstitutionalExpression(particulars), [
    { field: "objectives", values: ["Access to international markets", "Long-term commercial relationships"] },
    { field: "capacity", values: ["Mining / production"] },
    { field: "classification", values: ["Natural rough diamonds"] },
    { field: "supply", values: ["Continuing supply"] },
  ]);
  assert.equal(JSON.stringify(particulars), original);
});

test("Unknown and malformed stored values cannot become institutional responses", () => {
  assert.deepEqual(projectInstitutionalExpression({ objectives: [null, { private: "secret" }], supply: "constructor", classification: "OTHER<script>" }), []);
  assert.deepEqual(projectInstitutionalExpression(null), []);
});
