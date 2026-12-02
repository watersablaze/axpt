import { getPrincipal } from "@/domains/auth/getPrincipal";
import { JVC_EDITION_01 } from "@/domains/institutional-access/jvcEdition01";
import { readJvcPdf } from "@/domains/institutional-access/jvcEdition01Document";
import { resolveInstitutionalAccessWithClient } from "@/domains/institutional-access/resolveInstitutionalAccessWithClient";
import { prisma } from "@/infrastructure/db/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function GET() {
  const principal = await getPrincipal();
  if (!principal?.userId || !principal.email) {
    return new Response(null, { status: 401, headers });
  }

  const query = {
    client: prisma,
    identity: { userId: principal.userId, email: principal.email },
    ...JVC_EDITION_01,
  };
  const access = await resolveInstitutionalAccessWithClient(query);
  if (!access.allowed) return new Response(null, { status: 404, headers });

  let pdf: ArrayBuffer | null;
  try {
    pdf = await readJvcPdf();
  } catch {
    return new Response(null, { status: 503, headers });
  }
  if (!pdf) return new Response(null, { status: 404, headers });

  const current = await resolveInstitutionalAccessWithClient({ ...query, grantId: access.grant.id });
  if (!current.allowed) return new Response(null, { status: 404, headers });

  return new Response(pdf, {
    headers: {
      ...headers,
      "Content-Type": "application/pdf",
      "Content-Disposition": 'inline; filename="JVC-Partner-Review-Edition-01.pdf"',
      "X-Frame-Options": "SAMEORIGIN",
    },
  });
}
