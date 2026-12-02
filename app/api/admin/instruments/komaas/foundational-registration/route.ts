import { isSameOriginMutation } from "@/domains/auth/isSameOriginMutation";
import { acceptIndividualDelegationWithClient } from "@/domains/instruments/commands/acceptIndividualDelegationWithClient";
import { prisma } from "@/infrastructure/db/prisma";

const headers = { "Cache-Control": "no-store" };

export async function POST(request: Request): Promise<Response> {
  if (!isSameOriginMutation(request)) {
    return Response.json({ error: "INVALID_ORIGIN" }, { status: 403, headers });
  }
  if (process.env.KOMAAS_FOUNDATIONAL_REGISTRATION_ENABLED !== "true") {
    return Response.json({ error: "REGISTRATION_DISABLED" }, { status: 503, headers });
  }
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
    return Response.json({ error: "JSON_REQUIRED" }, { status: 415, headers });
  }

  const ids: unknown = await request.json().catch(() => null);
  if (
    !Array.isArray(ids) || ids.length !== 3 || new Set(ids).size !== 3 ||
    !ids.every((id): id is string => typeof id === "string" && id.length > 0 && id.trim() === id)
  ) {
    return Response.json({ error: "INVALID_DELEGATION_REGISTRATION" }, { status: 400, headers });
  }

  try {
    const registrations = await acceptIndividualDelegationWithClient({
      client: prisma,
      delegatedAuthorityIds: ids,
    });
    return Response.json({ registrations }, { headers });
  } catch (error) {
    if (error instanceof Error && error.message === "DELEGATION_REGISTRAR_UNAUTHORIZED") {
      return Response.json({ error: "DELEGATION_REGISTRAR_UNAUTHORIZED" }, { status: 403, headers });
    }
    return Response.json({ error: "REGISTRATION_NOT_CONFIRMED" }, { status: 409, headers });
  }
}
