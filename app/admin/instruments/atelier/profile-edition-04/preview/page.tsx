import NativePublication from "../../../../../instruments/review/[id]/[edition]/NativePublication";
import Link from "next/link";
import { notFound } from "next/navigation";
import Edition04Profile from "@/components/french-ward/profile/edition-04/Edition04Profile";
import { atelierPrisma } from "@/domains/instruments/atelier/db";
import { readNativePayload } from "@/domains/instruments/atelier/nativeContent";
import { projectDocumentaryCollection } from "@/domains/institutions/french-ward/profileEdition04/documentaryCollection";
import { expectedProfile04Digest } from "@/domains/institutions/french-ward/profileEdition04/issuedIdentity";
import { loadStudioProfile04, profile04DraftBeforeFinalCorrections } from "@/domains/institutions/french-ward/profileEdition04/studioPublication";
import { requireAtelierOperator } from "../../operator";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Preview Institutional Experience · Edition 04",
  robots: { index: false, follow: false },
};

export default async function PreviewInstitutionalExperience({ searchParams }: {
  searchParams: Promise<{ digest?: string; recipient?: string; view?: string }>;
}) {
  await requireAtelierOperator();
  const { digest, recipient, view } = await searchParams;
  const edition = await loadStudioProfile04();
  const publication = edition?.publication;
  const documentary = view === "documentary";
  if (view !== undefined && !documentary) notFound();
  if (!edition || !publication || publication.digest !== digest ||
      (!documentary && (edition.version.status !== "DRAFT" || edition.version.issuedAt || publication.sealedAt)) ||
      (publication.digest !== expectedProfile04Digest(edition) &&
        !(documentary && publication.digest === profile04DraftBeforeFinalCorrections.digest &&
          publication.revision === profile04DraftBeforeFinalCorrections.revision))) notFound();
  let content;
  try {
    content = readNativePayload(publication);
  } catch {
    notFound();
  }

  if (documentary) return <NativePublication content={content} profile={publication.profile}
    previewBack="/admin/instruments/atelier/profile-edition-04" />;

  const email = typeof recipient === "string" && recipient.length <= 254 ? recipient.trim() : "";
  const viewer = email ? await atelierPrisma.user.findUnique({
    where: { email }, select: { id: true, email: true },
  }) : null;
  const documents = viewer
    ? await projectDocumentaryCollection(atelierPrisma, { userId: viewer.id, email: viewer.email })
    : [];

  return <>
    <aside aria-label="Administrator preview" style={{ padding: "1rem" }}>
      <Link href="/admin/instruments/atelier/profile-edition-04">Return to Edition 04 operations</Link>
      <h1>Preview Institutional Experience</h1>
      <p>Prepared draft · <code style={{ overflowWrap: "anywhere" }}>{publication.digest}</code></p>
      <form>
        <input type="hidden" name="digest" value={publication.digest} />
        <label>Desk recipient email <input name="recipient" type="email" maxLength={254} /></label>{" "}
        <button type="submit">Check Desk eligibility</button>
      </form>
      <p>{email ? `${documents.length} eligible documents` : "Select a recipient to check Desk eligibility."}</p>
    </aside>
    <Edition04Profile documents={documents} />
  </>;
}
