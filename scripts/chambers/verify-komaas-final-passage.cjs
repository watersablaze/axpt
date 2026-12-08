"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const root = "src/domains/institutions/french-ward/commercial/loe/";

function load(file) {
  const source = fs.readFileSync(root + file + ".ts", "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
  const module = { exports: {} };
  new Function("module", "exports", outputText)(module, module.exports);
  return module.exports;
}

const { komaasLoePassage: passage } = load("komaasLoePassage");
const { mapKomaasDirectoryMembers: map } = load("mapKomaasDirectoryMembers");
const member = { canNominate: true };
const issued = { invitation: { reference: "inv" } };
const received = { ...issued, submission: { reference: "receipt" } };
assert.equal(passage(member), "nominate");
assert.equal(passage({ canNominate: false }), "inactive");
assert.equal(passage({ ...member, receipts: [{ nominationState: "NOMINATED" }] }), "review");
assert.equal(passage({ ...member, receipts: [issued] }), "recipient");
assert.equal(passage({ ...member, receipts: [{ ...issued, invitationStatus: "EXPIRED" }] }), "inactive");
assert.equal(passage({ ...member, receipts: [{ nominationState: "DECLINED" }] }), "inactive");
assert.equal(passage({ ...member, receipts: [issued, received] }), "received");
assert.equal(passage({ canNominate: false, receipts: [received] }), "received");
console.log("PASS_PASSAGE_PRECEDENCE_AND_ACTION_ELIGIBILITY");

const members = Array.from({length: 5}, (_, i) => ({ id: "canonical-" + (i + 1) }));
const config = Object.fromEntries(members.map((m, i) => ["asset-0" + (i + 1), m.id]));
assert.equal(map(JSON.stringify(config), members).length, 5);
assert.equal(map(JSON.stringify({...config, "asset-05": members[0].id}), members).length, 0);
assert.equal(map(JSON.stringify(config), members.slice(0, 4)).length, 4);
console.log("PASS_FIVE_SLOT_MAPPING_CONTRACT_SYNTHETIC");

const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const component = fs.readFileSync("app/chambers/rehearsal/KomaasMattersStage.tsx", "utf8");
const compiled = ts.transpileModule(component, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
} }).outputText;
const stage = { exports: {} };
let simulateConfirmation = false;
function moduleFor(path) {
  if (path === "react" && simulateConfirmation) return { ...React, useState: initial =>
    React.useState(initial === null ? { reference: "LOE-NOM-CONFIRMED", state: "NOMINATED" } : initial === false ? true : initial) };
  if (path === "react" || path === "react/jsx-runtime") return require(path);
  if (path.endsWith("komaasLoePassage")) return { komaasLoePassage: passage };
  if (path.endsWith("loeApplicationContract")) return { matterForDisplayEntry: (rows, id) => rows.find(row => row.displayEntryId === id) };
  if (path.endsWith("SharedChamberShell")) return { useChamberNavigation: () => null };
  if (path.endsWith("RelationshipDialog")) return {
    RelationshipDialog: ({ title, children }) => simulateConfirmation ? children(() => {}) : React.createElement("button", null, title),
  };
  if (path.endsWith("KomaasLoeDialog")) return { KomaasLoeDialog: () => null };
  return { default: {} };
}
new Function("module", "exports", "require", compiled)(stage, stage.exports, moduleFor);
const entry = { id: "member:example", name: "Example institution", kind: "ASSET_GROUP", qualification: "Admitted" };
const render = receipts => renderToStaticMarkup(React.createElement(stage.exports.KomaasMattersStage, {
  entries: [entry], selectedId: entry.id, preparations: {}, onNominate: async () => {},
  loeMatters: [{ displayEntryId: entry.id, canNominate: true, receipts }],
}));
assert.match(render([]), /Prepare LOE nomination/);
assert.doesNotMatch(render([received]), /Prepare LOE nomination/);
assert.match(render([received]), /Inspect recorded receipts/);
assert.doesNotMatch(render([issued]), /Prepare LOE nomination/);
console.log("PASS_RENDERED_MATTERS_NOMINATION_AND_RECEIPT_CONTROLS");

simulateConfirmation = true;
new Function("module", "exports", "require", compiled)(stage, stage.exports, moduleFor);
const completed = render([]);
assert.match(completed, /LOE-NOM-CONFIRMED · nominated/);
assert.match(completed, /Return to relationship/);
assert.doesNotMatch(completed, /Submit nomination to French-Ward/);
console.log("PASS_RENDERED_CONFIRMATION_REPLACES_INPUT");
