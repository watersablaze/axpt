import { NextResponse } from "next/server";

import {
  RECIPIENT_CONFIRMATION_FAILURE,
} from "./confirmationPolicy";

import {
  resolveRecipientEntranceDestination,
} from "./destination";

import type {
  ConfirmationFinalityResult,
} from "./confirmationFinality";

export const RECIPIENT_CONFIRMATION_COOKIE =
  "axpt_recipient_session";

function securityHeaders(): Headers {
  return new Headers({
    "Cache-Control": "no-store, max-age=0",
    "Pragma": "no-cache",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "X-Robots-Tag":
      "noindex, nofollow, noarchive",
  });
}

export function deniedConfirmationResponse():
  NextResponse {
  return NextResponse.json(
    RECIPIENT_CONFIRMATION_FAILURE,
    {
      status: 403,
      headers: securityHeaders(),
    },
  );
}

/*
 * A transport construction failure after
 * redemption must propagate to the caller.
 *
 * The endpoint orchestrator must contain
 * the exact redeemed session before
 * returning a neutral denial.
 *
 * Never serialize the finality result
 * directly into a response body.
 */
export function createConfirmationResponse(
  result: ConfirmationFinalityResult,
  now: Date = new Date(),
): NextResponse {
  if (result.status !== "ESTABLISHED") {
    return deniedConfirmationResponse();
  }

  const destination =
    resolveRecipientEntranceDestination(
      result.destination,
    );

  const expiry = result.expiresAt.getTime();

  const current = now.getTime();

  if (
    !destination ||
    destination !== result.destination ||
    !Number.isFinite(expiry) ||
    !Number.isFinite(current) ||
    expiry <= current ||
    expiry - current >
      7 * 24 * 60 * 60 * 1000 ||
    typeof result.token !== "string" ||
    result.token.length > 3500 ||
    !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(
      result.token,
    )
  ) {
    throw new Error(
      "RECIPIENT_RESPONSE_CONTRACT_FAILURE",
    );
  }

  const response = NextResponse.json(
    {
      ok: true,
      destination,
    },
    {
      status: 200,
      headers: securityHeaders(),
    },
  );

  response.cookies.set({
    name: RECIPIENT_CONFIRMATION_COOKIE,
    value: result.token,
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    path: "/",
    expires: new Date(expiry),
  });

  /*
   * This is a terminal route response, not
   * a middleware cookie propagation response.
   *
   * Preserve Set-Cookie while explicitly
   * removing redundant internal transport.
   */
  response.headers.delete(
    "x-middleware-set-cookie",
  );

  return response;
}
