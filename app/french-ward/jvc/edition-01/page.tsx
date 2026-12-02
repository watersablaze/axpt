import { notFound, redirect } from "next/navigation";

import { getPrincipal } from "@/domains/auth/getPrincipal";
import { JVC_EDITION_01, JVC_LOGIN_PATH, JVC_REVIEW_PATH } from "@/domains/institutional-access/jvcEdition01";
import { resolveInstitutionalAccessWithClient } from "@/domains/institutional-access/resolveInstitutionalAccessWithClient";
import { prisma } from "@/infrastructure/db/prisma";
import JvcReview from "./JvcReview";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "JVC · Edition 01 | AXPT",
  robots: { index: false, follow: false },
};

export default async function JvcReviewPage() {
  const principal = await getPrincipal();
  if (!principal?.userId || !principal.email) redirect(JVC_LOGIN_PATH);
  const access = await resolveInstitutionalAccessWithClient({
    client: prisma,
    identity: { userId: principal.userId, email: principal.email },
    ...JVC_EDITION_01,
  });
  if (!access.allowed) notFound();

  return <JvcReview pdfPath={JVC_REVIEW_PATH + "/pdf"} />;
}
