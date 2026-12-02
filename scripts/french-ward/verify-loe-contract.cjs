const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");

const ts = require(
  process.env.LOE_TYPESCRIPT || "typescript"
);

const root = path.resolve(
  __dirname,
  "../../src/domains/institutions/french-ward/commercial/loe"
);

const prior = Module._extensions[".ts"];

Module._extensions[".ts"] = (module, filename) => {
  const result = ts.transpileModule(
    fs.readFileSync(filename, "utf8"),
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2020,
        module: ts.ModuleKind.CommonJS,
        strict: true,
      },
      reportDiagnostics: true,
      fileName: filename,
    }
  );

  const errors = (result.diagnostics || [])
    .filter(d => d.category === ts.DiagnosticCategory.Error);

  assert.equal(errors.length, 0);

  module._compile(result.outputText, filename);
};

let passed = 0;

try {
  const { validateLoeParticulars: validate } = require(
    path.join(root, "validateLoeParticulars.ts")
  );

  const fixture = {
    legalName: "Synthetic Mining Institution",
    jurisdiction: "South Africa",
    representative: "Synthetic Representative",
    position: "Director",
    email: "representative@example.invalid",
    authority: "REPRESENT|SIGN",
    mission: "Responsible resource commercialization.",
    objectives: "MARKETS|LOCAL_DEVELOPMENT",
    capacity: "PRODUCER",
    classification: "ROUGH",
    quantity: "1000",
    origin: "South Africa",
    supply: "NOW",
    ownership: "OWN",
    documents: "REGISTRATION|LICENCE",
    readiness: "READY",
    valuationStatus: "YES",
    valuation: "10000 USD",
    ethicalAffirmation: "true",
    accuracyAffirmation: "true",
    nonBindingAffirmation: "true",
  };

  function omit(obj, ...keys) {
    const copy = { ...obj };
    for (const key of keys) delete copy[key];
    return copy;
  }

  function accepted(name, input) {
    const result = validate(input);
    assert.equal(result.ok, true, JSON.stringify(result));
    passed++;
    console.log("PASS", name);
  }

  function denied(name, input, field) {
    const result = validate(input);
    assert.equal(result.ok, false, JSON.stringify(result));

    assert(
      result.issues.some(issue => issue.field === field),
      JSON.stringify(result)
    );

    passed++;
    console.log("PASS", name);
  }

  accepted("Complete resource expression", fixture);

  accepted(
    "Optional particulars may be omitted",
    omit(fixture, "quantity", "origin", "valuation", "supply")
  );

  denied(
    "Required institution name",
    omit(fixture, "legalName"),
    "legalName"
  );

  denied(
    "Invalid email",
    { ...fixture, email: "invalid" },
    "email"
  );

  denied(
    "Unknown readiness state",
    { ...fixture, readiness: "UNKNOWN" },
    "readiness"
  );

  denied(
    "Duplicate selection",
    { ...fixture, authority: "SIGN|SIGN" },
    "authority"
  );

  denied(
    "Invalid document selection",
    { ...fixture, documents: "REGISTRATION|UNKNOWN" },
    "documents"
  );

  denied(
    "Nonpositive resource quantity",
    { ...fixture, quantity: "0" },
    "quantity"
  );

  denied(
    "Negative resource quantity",
    { ...fixture, quantity: "-1000" },
    "quantity"
  );

  denied(
    "Unaffirmed ethical declaration",
    { ...fixture, ethicalAffirmation: "false" },
    "ethicalAffirmation"
  );

  denied(
    "Unconfirmed individual authority",
    omit(fixture, "accuracyAffirmation"),
    "accuracyAffirmation"
  );

  denied(
    "Unaccepted nonbinding declaration",
    omit(fixture, "nonBindingAffirmation"),
    "nonBindingAffirmation"
  );

  denied(
    "Client institution injection",
    { ...fixture, institutionId: "client-injected" },
    "institutionId"
  );

  denied(
    "Client grant injection",
    { ...fixture, grantId: "client-injected" },
    "grantId"
  );

  denied(
    "Client declaration injection",
    { ...fixture, declarationVersion: "client-injected" },
    "declarationVersion"
  );

  denied(
    "Inconsistent valuation",
    { ...fixture, valuationStatus: "NOT_YET" },
    "valuation"
  );

  denied(
    "Services-only valuation on resource expression",
    {
      ...omit(fixture, "valuation"),
      valuationStatus: "NOT_APPLICABLE",
    },
    "valuationStatus"
  );

  const services = {
    ...omit(
      fixture,
      "quantity",
      "origin",
      "location",
      "supply",
      "valuation"
    ),
    classification: "SERVICES_ONLY",
    capacity: "PROCESSOR",
    ownership: "PROCESSING",
    valuationStatus: "NOT_APPLICABLE",
  };

  accepted("Services-only expression", services);

  denied(
    "Services-only quantity rejected",
    { ...services, quantity: "1000" },
    "quantity"
  );

  denied(
    "Superseded timeline rejected",
    { ...fixture, timeline: "30_DAYS" },
    "timeline"
  );

  denied("Invalid submission body", null, "body");

  assert.equal(passed, 21);

  console.log(`${passed}/21 PURE DOMAIN REGRESSIONS PASS`);

} finally {
  if (prior) Module._extensions[".ts"] = prior;
  else delete Module._extensions[".ts"];
}
