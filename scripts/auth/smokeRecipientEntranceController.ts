import assert from "node:assert/strict";

import {
  generateRecipientEntranceCredential,
} from "../../src/domains/auth/recipientEntrance/credential";

import {
  createConfirmationController,
} from "../../src/domains/auth/recipientEntrance/confirmationController";

const credential =
  generateRecipientEntranceCredential();

const fragment = "#" + credential;

async function main() {
  let submissions = 0;
  let removals = 0;

  const controller =
    createConfirmationController({
      removeFragment() {
        removals++;
      },

      async submit(input) {
        submissions++;

        assert.deepEqual(
          input,
          { credential },
        );

        return true;
      },
    });

  assert.equal(
    await controller.confirm(),
    "INITIAL",
  );

  assert.equal(submissions, 0);

  console.log("PASS_PREINITIALIZATION_DENIAL");

  assert.equal(
    controller.initialize(fragment),
    "READY",
  );

  assert.equal(removals, 1);
  assert.equal(submissions, 0);

  console.log("PASS_FRAGMENT_REMOVAL_BEFORE_CONFIRMATION");

  assert.equal(
    controller.initialize("#invalid"),
    "READY",
  );

  assert.equal(removals, 1);

  console.log("PASS_INITIALIZATION_IDEMPOTENCY");

  assert.equal(
    await controller.confirm(),
    "COMPLETE",
  );

  assert.equal(submissions, 1);

  console.log("PASS_DELIBERATE_CONFIRMATION");

  assert.equal(
    await controller.confirm(),
    "COMPLETE",
  );

  assert.equal(submissions, 1);

  console.log("PASS_COMPLETED_REPLAY_DENIAL");

  let malformedRemovals = 0;

  const malformed =
    createConfirmationController({
      removeFragment() {
        malformedRemovals++;
      },

      async submit() {
        throw new Error("UNEXPECTED_SUBMISSION");
      },
    });

  assert.equal(
    malformed.initialize("#invalid"),
    "FAILED",
  );

  assert.equal(malformedRemovals, 1);

  assert.equal(
    await malformed.confirm(),
    "FAILED",
  );

  console.log("PASS_MALFORMED_FRAGMENT_SANITATION");

  const sanitationFailure =
    createConfirmationController({
      removeFragment() {
        throw new Error("SYNTHETIC_HISTORY_FAILURE");
      },

      async submit() {
        throw new Error("UNEXPECTED_SUBMISSION");
      },
    });

  assert.equal(
    sanitationFailure.initialize(fragment),
    "FAILED",
  );

  assert.equal(
    await sanitationFailure.confirm(),
    "FAILED",
  );

  console.log("PASS_SANITATION_FAILURE_DENIAL");

  let release!: (accepted: boolean) => void;

  const pending = new Promise<boolean>(
    resolve => {
      release = resolve;
    },
  );

  let concurrentSubmissions = 0;

  const concurrent =
    createConfirmationController({
      removeFragment() {},

      submit() {
        concurrentSubmissions++;

        return pending;
      },
    });

  concurrent.initialize(fragment);

  const first = concurrent.confirm();

  assert.equal(
    concurrent.getState(),
    "SUBMITTING",
  );

  const competing = await Promise.all(
    Array.from(
      { length: 8 },
      () => concurrent.confirm(),
    ),
  );

  assert.ok(
    competing.every(
      state => state === "SUBMITTING",
    ),
  );

  assert.equal(concurrentSubmissions, 1);

  release(true);

  assert.equal(await first, "COMPLETE");

  console.log("PASS_SYNCHRONOUS_SUBMISSION_LOCK");

  for (const submit of [
    async () => false,

    async () => {
      throw new Error("SYNTHETIC_TRANSPORT_FAILURE");
    },
  ]) {
    let attempts = 0;

    const failure =
      createConfirmationController({
        removeFragment() {},

        async submit() {
          attempts++;
          return submit();
        },
      });

    failure.initialize(fragment);

    assert.equal(
      await failure.confirm(),
      "FAILED",
    );

    assert.equal(
      await failure.confirm(),
      "FAILED",
    );

    assert.equal(attempts, 1);
  }

  console.log("PASS_TERMINAL_TRANSPORT_FAILURE");

  let disposedSubmissions = 0;

  const disposed =
    createConfirmationController({
      removeFragment() {},

      async submit() {
        disposedSubmissions++;
        return true;
      },
    });

  disposed.initialize(fragment);

  disposed.dispose();

  assert.equal(
    await disposed.confirm(),
    "FAILED",
  );

  assert.equal(disposedSubmissions, 0);

  console.log("PASS_DISPOSAL_PREVENTS_SUBMISSION");

  let completeLate!: (accepted: boolean) => void;

  const late =
    createConfirmationController({
      removeFragment() {},

      submit() {
        return new Promise<boolean>(
          resolve => {
            completeLate = resolve;
          },
        );
      },
    });

  late.initialize(fragment);

  const lateResult = late.confirm();

  late.dispose();

  completeLate(true);

  assert.equal(await lateResult, "FAILED");

  assert.equal(
    late.getState(),
    "FAILED",
  );

  console.log("PASS_LATE_RESULT_SUPPRESSION");

  assert.ok(
    !JSON.stringify(controller).includes(
      credential,
    ),
  );

  assert.deepEqual(
    Object.keys(controller).sort(),
    [
      "confirm",
      "dispose",
      "getState",
      "initialize",
    ],
  );

  console.log("PASS_CREDENTIAL_NOT_EXPOSED_BY_CONTROLLER");

  console.log(
    "PASS_CONTROLLER_REGRESSION_GROUPS_12_OF_12",
  );
}

main().catch(error => {
  console.error(
    "CONTROLLER_QUALIFICATION_FAILED",
    error?.code ?? error?.name ?? "UNKNOWN",
  );

  process.exitCode = 1;
});
