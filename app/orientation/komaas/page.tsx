import { notFound, redirect } from "next/navigation";
import { getSessionFromCookie } from "@/lib/auth/session";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { prisma } from "@/infrastructure/db/prisma";
import { resolveInstitutionalAccessWithClient } from "@/domains/institutional-access/resolveInstitutionalAccessWithClient";
import { KOMAAS_ORIENTATION_EDITION_01, KOMAAS_ORIENTATION_LOGIN } from "@/domains/institutional-access/komaasOrientationEdition01";
import OrientationFolio, { parseOrientationChapter } from "../../chambers/komaas/_consortiumOrientation/OrientationFolio";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";
export const metadata = {
  title: "Komaas Consortium Network Orientation | AXPT",
  robots: { index: false, follow: false },
};

export default async function InternalOrientationPage({ searchParams }: {
  searchParams: Promise<{ consortiumOrientation?: string | string[] }>;
}) {
  const session = await getSessionFromCookie();
  if (!session?.userId) redirect(KOMAAS_ORIENTATION_LOGIN);
  const principal = await getPrincipal();
  if (!session.persistedSessionId || !principal ||
      principal.userId !== session.userId ||
      principal.sessionId !== session.persistedSessionId) notFound();

  const access = await resolveInstitutionalAccessWithClient({
    client: prisma,
    identity: { userId: principal.userId, email: principal.email },
    ...KOMAAS_ORIENTATION_EDITION_01,
  });
  if (!access.allowed) notFound();

  const { consortiumOrientation } = await searchParams;
  const chapter = consortiumOrientation === undefined
    ? 0 : parseOrientationChapter(consortiumOrientation);
  if (chapter === null) notFound();
  return <OrientationFolio chapter={chapter} />;
}
