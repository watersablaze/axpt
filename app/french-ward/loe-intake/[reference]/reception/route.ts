import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { isSameOriginMutation } from "@/domains/auth/isSameOriginMutation";
import { isLoeRuntimeEnabled } from "@/domains/institutions/french-ward/commercial/loe/loeRuntimeBoundary";
import {
  deliveredCredentialCookie,
  deliveredCredentialOptions,
  deliveredCredentialPath,
  validDeliveredReference,
  validDeliveredCredential,
} from "@/domains/institutions/french-ward/commercial/loe/loeDeliveredCredential";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ reference: string }> };

const headers = {
  "Cache-Control": "no-store, private",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
};

export async function GET(_request: Request, context: Context) {
  const { reference } = await context.params;
  if (!isLoeRuntimeEnabled() || !validDeliveredReference(reference))
    return new Response(null, { status: 404, headers });

  const nonce = randomBytes(24).toString("base64");
  const target = deliveredCredentialPath(reference);

  const script = `
    (async function () {
      const fragment = location.hash;
      history.replaceState(null, "", location.pathname);

      const match = /^#credential=([A-Za-z0-9_-]{43})$/.exec(fragment);
      const target = ${JSON.stringify(target)};

      if (!match) {
        location.replace(target);
        return;
      }

      try {
        const result = await fetch(location.pathname, {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          redirect: "error",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ credential: match[1] })
        });
        if (!result.ok) throw Error("Reception unavailable");
        location.replace(target);
      } catch {
        document.getElementById("status").textContent =
          "Automatic reception could not be completed. Continue using your private invitation credential.";
        document.getElementById("recovery").hidden = false;
      }
    })();
  `;

  return new Response(
    '<!doctype html><html lang="en"><head>' +
    '<meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="referrer" content="no-referrer">' +
    '<title>Secure invitation reception</title></head><body>' +
    '<main><h1>The Open Threshold</h1>' +
    '<p id="status" role="status">Preparing your private invitation.</p>' +
    '<p id="recovery" hidden><a href="' + target + '">Continue to secure entrance</a></p>' +
    '<noscript><p><a href="' + target + '">Continue using manual credential entry</a></p></noscript>' +
    '</main><script nonce="' + nonce + '">' + script +
    '</script></body></html>',
    {
      headers: {
        ...headers,
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy":
          "default-src 'none'; script-src 'nonce-" + nonce +
          "'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
      },
    },
  );
}

export async function POST(request: Request, context: Context) {
  const { reference } = await context.params;
  if (!isLoeRuntimeEnabled() || !validDeliveredReference(reference))
    return new Response(null, { status: 404, headers });

  if (!isSameOriginMutation(request))
    return new Response(null, { status: 403, headers });

  if (request.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json")
    return new Response(null, { status: 415, headers });

  let body: unknown;
  try { body = await request.json(); }
  catch { return new Response(null, { status: 400, headers }); }

  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).length !== 1 || !("credential" in body) ||
      !validDeliveredCredential(body.credential))
    return new Response(null, { status: 400, headers });

  // Transport only. This operation does not establish invitation admission.
  const response = new NextResponse(null, { status: 204, headers });
  response.cookies.set(
    deliveredCredentialCookie(reference),
    body.credential,
    deliveredCredentialOptions(reference),
  );
  return response;
}
