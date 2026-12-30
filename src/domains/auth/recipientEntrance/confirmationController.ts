import {
  extractConfirmationCredential,
  transitionConfirmation,
  type ConfirmationState,
} from "./confirmationPolicy";

export type ConfirmationControllerDependencies = {
  removeFragment(): void;

  submit(
    input: { credential: string },
  ): Promise<boolean>;
};

/*
 * Browser-safe interaction controller.
 *
 * No storage, navigation, authority resolution,
 * cookie handling or automatic network activity.
 */
export function createConfirmationController(
  dependencies: ConfirmationControllerDependencies,
) {
  let state: ConfirmationState = "INITIAL";

  let credential: string | null = null;

  let disposed = false;

  function getState(): ConfirmationState {
    return state;
  }

  function initialize(
    fragment: unknown,
  ): ConfirmationState {
    if (disposed || state !== "INITIAL") {
      return state;
    }

    try {
      /*
       * Remove even malformed fragments.
       * Do not retain a credential if URL
       * sanitation cannot be completed.
       */
      dependencies.removeFragment();

      credential =
        extractConfirmationCredential(fragment);

      state = transitionConfirmation(
        state,
        credential
          ? "CREDENTIAL_AVAILABLE"
          : "CREDENTIAL_UNAVAILABLE",
      );
    } catch {
      credential = null;

      state = transitionConfirmation(
        state,
        "CREDENTIAL_UNAVAILABLE",
      );
    }

    return state;
  }

  async function confirm(): Promise<ConfirmationState> {
    if (
      disposed ||
      state !== "READY" ||
      credential === null
    ) {
      return state;
    }

    /*
     * Lock synchronously before invoking
     * any asynchronous transport.
     */
    state = transitionConfirmation(
      state,
      "CONFIRM",
    );

    const submittedCredential = credential;

    credential = null;

    try {
      const accepted =
        await dependencies.submit({
          credential: submittedCredential,
        });

      if (!disposed) {
        state = transitionConfirmation(
          state,
          accepted === true
            ? "ACCEPT"
            : "REJECT",
        );
      }
    } catch {
      if (!disposed) {
        state = transitionConfirmation(
          state,
          "REJECT",
        );
      }
    }

    return state;
  }

  function dispose(): void {
    disposed = true;

    credential = null;

    if (state === "INITIAL") {
      state = transitionConfirmation(
        state,
        "CREDENTIAL_UNAVAILABLE",
      );
    } else if (
      state === "READY" ||
      state === "SUBMITTING"
    ) {
      state = "FAILED";
    }
  }

  return Object.freeze({
    initialize,
    confirm,
    getState,
    dispose,
  });
}
