"use client";

import {
  useEffect,
  useRef,
  useState,
} from "react";

import {
  createConfirmationController,
} from "@/domains/auth/recipientEntrance/confirmationController";

import {
  RECIPIENT_CONFIRMATION_ENDPOINT,
  RECIPIENT_CONFIRMATION_FAILURE,
  type ConfirmationState,
} from "@/domains/auth/recipientEntrance/confirmationPolicy";

import {
  resolveRecipientEntranceDestination,
} from "@/domains/auth/recipientEntrance/destination";

import styles from "./surface.module.css";

type Controller = ReturnType<
  typeof createConfirmationController
>;

export default function ConfirmationSurface() {
  const [state, setState] =
    useState<ConfirmationState>("INITIAL");

  const controllerRef =
    useRef<Controller | null>(null);

  const destinationRef =
    useRef<string | null>(null);

  const transportRef =
    useRef<AbortController | null>(null);

  const lifecycleRef = useRef(0);

  useEffect(() => {
    const lifecycle = ++lifecycleRef.current;

    let active = true;

    /*
     * Defer initialization until the current
     * lifecycle setup has settled.
     *
     * React Strict Mode's initial setup/cleanup
     * cycle must not consume the fragment twice.
     */
    queueMicrotask(() => {
      if (
        !active ||
        lifecycleRef.current !== lifecycle
      ) {
        return;
      }

      const controller =
        createConfirmationController({
          removeFragment() {
            window.history.replaceState(
              window.history.state,
              "",
              window.location.pathname,
            );

            if (
              window.location.hash ||
              window.location.search
            ) {
              throw new Error(
                "ENTRANCE_SANITATION_FAILED",
              );
            }
          },

          async submit(input) {
            const transport =
              new AbortController();

            transportRef.current = transport;

            const timeout = window.setTimeout(
              () => transport.abort(),
              15000,
            );

            try {
              const response = await fetch(
                RECIPIENT_CONFIRMATION_ENDPOINT,
                {
                  method: "POST",
                  mode: "same-origin",
                  credentials: "same-origin",
                  redirect: "error",
                  cache: "no-store",
                  referrerPolicy: "strict-origin",
                  signal: transport.signal,
                  headers: {
                    "Content-Type":
                      "application/json",
                    Accept: "application/json",
                  },
                  body: JSON.stringify(input),
                },
              );

              if (
                !active ||
                !response.ok ||
                transport.signal.aborted
              ) {
                return false;
              }

              const result: unknown =
                await response.json();

              if (
                !active ||
                transport.signal.aborted ||
                typeof result !== "object" ||
                result === null ||
                !("ok" in result) ||
                result.ok !== true ||
                !("destination" in result)
              ) {
                return false;
              }

              const destination =
                resolveRecipientEntranceDestination(
                  result.destination,
                );

              if (!destination) {
                return false;
              }

              destinationRef.current =
                destination;

              return true;
            } finally {
              window.clearTimeout(timeout);

              if (
                transportRef.current === transport
              ) {
                transportRef.current = null;
              }
            }
          },
        });

      controllerRef.current = controller;

      setState(
        controller.initialize(
          window.location.hash,
        ),
      );
    });

    function retireInteraction() {
      active = false;

      controllerRef.current?.dispose();
      transportRef.current?.abort();

      controllerRef.current = null;
      transportRef.current = null;
      destinationRef.current = null;
    }

    function handlePageHide() {
      retireInteraction();
    }

    function handlePageShow(
      event: PageTransitionEvent,
    ) {
      if (event.persisted) {
        retireInteraction();
        setState("FAILED");
      }
    }

    window.addEventListener(
      "pagehide",
      handlePageHide,
    );

    window.addEventListener(
      "pageshow",
      handlePageShow,
    );

    return () => {
      retireInteraction();

      window.removeEventListener(
        "pagehide",
        handlePageHide,
      );

      window.removeEventListener(
        "pageshow",
        handlePageShow,
      );
    };
  }, []);

  async function confirm() {
    const controller =
      controllerRef.current;

    if (
      !controller ||
      controller.getState() !== "READY"
    ) {
      return;
    }

    const pending = controller.confirm();

    setState(controller.getState());

    const result = await pending;

    if (
      controllerRef.current !== controller
    ) {
      return;
    }

    if (result === "COMPLETE") {
      const destination =
        destinationRef.current;

      destinationRef.current = null;

      if (destination) {
        setState("COMPLETE");

        window.location.replace(destination);

        return;
      }

      setState("FAILED");
      return;
    }

    setState(result);
  }

  const failed = state === "FAILED";

  const pending =
    state === "INITIAL" ||
    state === "SUBMITTING" ||
    state === "COMPLETE";

  return (
    <main className={styles.entrance}>
      <header className={styles.header}>
        <span className={styles.wordmark}>
          AXPT
        </span>

        <span className={styles.classification}>
          Secure entrance
        </span>
      </header>

      <section
        className={styles.content}
        aria-labelledby="entrance-heading"
      >
        <div
          className={styles.axis}
          aria-hidden="true"
        />

        <p className={styles.eyebrow}>
          Institutional entrance
        </p>

        <h1 id="entrance-heading">
          {failed
            ? "Entrance unavailable."
            : "Welcome."}
        </h1>

        <p
          className={styles.description}
          role="status"
          aria-live="polite"
        >
          {failed
            ? RECIPIENT_CONFIRMATION_FAILURE.message
            : state === "SUBMITTING"
              ? "Establishing secure access."
              : state === "COMPLETE"
                ? "Opening your institutional space."
                : "Continue to your authorized institutional space."}
        </p>

        {!failed && (
          <button
            type="button"
            className={styles.confirm}
            disabled={pending}
            onClick={confirm}
          >
            {state === "INITIAL"
              ? "Preparing entrance"
              : state === "SUBMITTING"
                ? "Confirming access"
                : state === "COMPLETE"
                  ? "Opening entrance"
                  : "Continue securely"}
          </button>
        )}

        {failed && (
          <p className={styles.guidance}>
            Return to your original institutional
            correspondence or contact your
            institutional representative.
          </p>
        )}

        <noscript>
          JavaScript is required to complete
          secure entrance.
        </noscript>
      </section>

      <footer className={styles.footer}>
        <span>Axis Point</span>

        <span>
          Institutional coordination
        </span>
      </footer>
    </main>
  );
}
