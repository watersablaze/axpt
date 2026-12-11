import { NextResponse } from "next/server";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { broadInstitutionalAccess, canAdministerFrenchWardProfile, currentFrenchWardProfileResource } from "@/domains/institutional-access/frenchWardProfileAdministration";
import { decideProfileAccessWithClient } from "@/domains/institutional-access/manageProfileAccessWithClient";
import { decideCommercialIntakeAccessWithClient } from "@/domains/institutional-access/manageCommercialIntakeAccessWithClient";
import { decideInstitutionalAccessWithClient } from "@/domains/institutional-access/manageInstitutionalAccessWithClient";
import { isGsamScoAccessResource } from "@/domains/institutional-access/gsamScoAccessResources";
import { prisma } from "@/infrastructure/db/prisma";

export async function POST(request: Request) {
  const principal = await getPrincipal();
  if (!principal) {
    return NextResponse.json({ ok: false, error: "Authentication required" }, { status: 401 });
  }
  const broad = broadInstitutionalAccess(principal);
  if (!broad && !await canAdministerFrenchWardProfile(prisma, principal)) {
    return NextResponse.json({ ok: false, error: "Not authorized" }, { status: 403 });
  }

  let body: unknown;
  try { body = await request.json(); }
  catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
  }

  const input = body as Record<string, unknown>;
  const requestId = typeof input.requestId === "string" ? input.requestId.trim() : "";
  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  const decision = input.decision;
  if (!requestId || !reason || reason.length > 3000 ||
      (decision !== "APPROVED" && decision !== "DECLINED")) {
    return NextResponse.json({ ok: false, error: "Request, decision and reason required" }, { status: 400 });
  }

  const expiresAt = typeof input.expiresAt === "string"
    ? new Date(input.expiresAt) : undefined;
  if (decision === "APPROVED" &&
      (!expiresAt || !Number.isFinite(expiresAt.getTime()) || expiresAt <= new Date())) {
    return NextResponse.json({ ok: false, error: "Future expiration required" }, { status: 400 });
  }

  try {
    const accessRequest =
      await prisma.institutionalAccessRequest.findUnique({
        where: { id: requestId, ...(broad ? {} : currentFrenchWardProfileResource()) },
        select: { scope: true, resourceReference: true, resourceVersion: true },
      });

    if (!accessRequest) {
      return NextResponse.json(
        { ok: false, error: "Access request not found." },
        { status: 404 },
      );
    }

    const isSCO = isGsamScoAccessResource(accessRequest.scope, accessRequest.resourceReference, accessRequest.resourceVersion);
    const decide =
      accessRequest.scope === "PROFILE_VIEW"
        ? decideProfileAccessWithClient
        : accessRequest.scope === "LOI_INTAKE_ACCESS"
          ? decideCommercialIntakeAccessWithClient
          : isSCO
            ? (args: Parameters<typeof decideInstitutionalAccessWithClient>[0]) =>
                decideInstitutionalAccessWithClient({
                  ...args,
                  provisionRecipient: true,
                  expectedResource: {
                    scope: "SUPPORTING_DOCUMENT_VIEW",
                    resourceReference: accessRequest.resourceReference,
                    resourceVersion: accessRequest.resourceVersion,
                  },
                })
            : null;

    if (!decide) {
      return NextResponse.json(
        { ok: false, error: "Unsupported access scope." },
        { status: 409 },
      );
    }

    const result =
      await decide({
        client: prisma,
        actor: principal,
        requestId,
        decision,
        reason,
        expiresAt,
      });

    return NextResponse.json({ ok: true, result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.startsWith("MISSING_PERMISSION:")) {
      return NextResponse.json({ ok: false, error: "Not authorized" }, { status: 403 });
    }
    if (message === "ACCESS_REQUEST_RESOURCE_MISMATCH") {
      return NextResponse.json({ ok: false, error: "This request does not target the current resource edition." }, { status: 409 });
    }
    if (message === "RECIPIENT_EMAIL_RECONCILIATION_REQUIRED") {
      return NextResponse.json({ ok: false, error: "Existing account email requires operator reconciliation." }, { status: 409 });
    }
    if (message === "ACCESS_REQUEST_NOT_PENDING" || message === "ACCESS_REQUEST_ALREADY_DECIDED") {
      return NextResponse.json({ ok: false, error: "Request is no longer pending." }, { status: 409 });
    }
    console.error("[institutional-access:decision]", error);
    return NextResponse.json({ ok: false, error: "Decision could not be recorded." }, { status: 500 });
  }
}
