
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");

const ts = require(
  process.env.LOE_TYPESCRIPT || "typescript"
);

const prior = Module._extensions[".ts"];

Module._extensions[".ts"] = (mod, file) => {
  const output = ts.transpileModule(
    fs.readFileSync(file, "utf8"),
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2020,
        module: ts.ModuleKind.CommonJS,
      },
      fileName: file,
      reportDiagnostics: true,
    }
  );

  assert.equal(
    (output.diagnostics || []).filter(d =>
      d.category === ts.DiagnosticCategory.Error
    ).length,
    0
  );

  mod._compile(output.outputText, file);
};

let passed = 0;

function check(name, fn) {
  fn();
  passed++;
  console.log("PASS", name);
}

try {
  const root = path.resolve(
    __dirname,
    "../../src/domains/institutions/french-ward/commercial/loe"
  );

  const contract = require(
    path.join(root, "loeContract.ts")
  );

  const declaration = require(
    path.join(root, "loeDeclarationSnapshot.ts")
  );

  const partnership =
    "the partnership between French-Ward, Inc. and King Komana of the Komaas Network";

  const snapshot =
    declaration.buildLoeDeclarationSnapshot(partnership);

  check("Canonical declaration edition", () => {
    assert.equal(
      snapshot.version,
      contract.LOE_INSTRUMENT.declarationVersion
    );
  });

  check("Canonical declaration language", () => {
    assert.equal(
      snapshot.language,
      contract.LOE_INSTRUMENT.language
    );
  });

  check("Foundational paragraphs retained", () => {
    assert.deepEqual(
      snapshot.paragraphs.slice(0, 2),
      declaration.LOE_ETHICAL_PARAGRAPHS
    );
  });

  check("Exact Komaas participation statement", () => {
    assert.equal(
      snapshot.paragraphs[2],
      "Through this expression, we declare our intention to participate within the commercial framework established through the partnership between French-Ward, Inc. and King Komana of the Komaas Network, in accordance with these principles."
    );
  });

  check("Universal declaration fallback", () => {
    const general =
      declaration.buildLoeDeclarationSnapshot();

    assert.equal(
      general.paragraphs[2],
      "Through this expression, we declare our intention to engage with French-Ward, Inc. in accordance with these principles."
    );
  });

  check("All affirmation keys represented", () => {
    assert.deepEqual(
      Object.keys(snapshot.affirmations).sort(),
      [...contract.LOE_AFFIRMATIONS].sort()
    );
  });

  check("Exact ethical affirmation", () => {
    assert.equal(
      snapshot.affirmations.ethicalAffirmation,
      declaration.LOE_ETHICAL_AFFIRMATION
    );
  });

  check("Exact accuracy affirmation", () => {
    assert.equal(
      snapshot.affirmations.accuracyAffirmation,
      declaration.LOE_CLOSING_DECLARATION
    );
  });

  check("Exact nonbinding affirmation", () => {
    assert.equal(
      snapshot.affirmations.nonBindingAffirmation,
      declaration.LOE_NON_BINDING_DECLARATION
    );
  });

  check("Serializable declaration snapshot", () => {
    assert.deepEqual(
      JSON.parse(JSON.stringify(snapshot)),
      snapshot
    );
  });

  assert.equal(passed, 10);

  console.log(
    `${passed}/10 DECLARATION REGRESSIONS PASS`
  );
} finally {
  if (prior) Module._extensions[".ts"] = prior;
  else delete Module._extensions[".ts"];
}
