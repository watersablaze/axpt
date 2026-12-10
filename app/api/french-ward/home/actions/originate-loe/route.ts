import { isSameOriginMutation } from "@/domains/auth/isSameOriginMutation";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { prisma } from "@/infrastructure/db/prisma";
import { getSessionFromCookie } from "@/lib/auth/session";
import { isLoeRuntimeEnabled } from "@/domains/institutions/french-ward/commercial/loe/loeRuntimeBoundary";
import { parseNomination } from "@/domains/institutions/french-ward/commercial/loe/loeApplicationContract";
import { originateFrenchWardLoeWithClient } from "@/domains/institutions/french-ward/commercial/loe/nominateLoeRecipientWithClient";

const headers = { "Cache-Control": "no-store" };

export async function POST(request: Request): Promise<Response> {
  if (!isLoeRuntimeEnabled()) {
    return Response.json({ error: "LOE_RUNTIME_NOT_AUTHORIZED" }, { status: 503, headers });
  }
  if (!isSameOriginMutation(request)) {
    return Response.json({ error: "LOE_INVALID_ORIGIN" }, { status: 403, headers });
  }
  const session = await getSessionFromCookie();
  const principal = await getPrincipal();
  if (!session?.persistedSessionId || !principal ||
      session.userId !== principal.userId || session.persistedSessionId !== principal.sessionId) {
    return Response.json({ error: "LOE_AUTHENTICATION_REQUIRED" }, { status: 401, headers });
  }
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
    return Response.json({ error: "LOE_JSON_REQUIRED" }, { status: 415, headers });
  }
  const raw: unknown = await request.json().catch(() => null);
  try { parseNomination(raw); }
  catch { return Response.json({ error: "LOE_ORIGINATION_INVALID" }, { status: 400, headers }); }
  try {
    const result = await originateFrenchWardLoeWithClient({
      client: prisma, raw, userId: principal.userId, sessionId: session.persistedSessionId,
    });
    return Response.json(result, { status: 201, headers });
  } catch {
    return Response.json({ error: "LOE_ORIGINATION_NOT_CONFIRMED" }, { status: 409, headers });
  }
}
