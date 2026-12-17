import { notFound, redirect } from "next/navigation";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { preliminaryReviewPath, preliminaryReviewPattern } from "@/domains/instruments/atelier/paths";
import { viewPreliminaryReview } from "@/domains/instruments/atelier/preliminaryReview";
import NativePublication from "../../review/[id]/[edition]/NativePublication";

export const dynamic = "force-dynamic";
export const metadata = { title: "Preliminary review | AXPT", robots: { index: false, follow: false } };

export default async function PreliminaryReview({ params }: { params: Promise<{ grantId: string }> }) {
  const { grantId } = await params;
  const path = preliminaryReviewPath(grantId);
  if (!preliminaryReviewPattern.test(path)) notFound();
  const actor = await getPrincipal();
  if (!actor?.userId || !actor.email) redirect("/login?next=" + encodeURIComponent(path));
  const pin = await viewPreliminaryReview(grantId, actor);
  if (!pin) notFound();

  return <>
    <aside role="note" style={{ padding: "1rem", textAlign: "center" }}>
      <strong>Nonbinding preliminary review · Draft revision {pin.revision}</strong>
      <p>For discussion only. No signature or transaction action is available.</p>
      <small>Content SHA-256 <code style={{ overflowWrap: "anywhere" }}>{pin.digest}</code></small>
      {pin.agreement && <p><a href={path + "/agreement/" + pin.agreement.id + "?download=1"}>Download agreement PDF</a>
        {" · "}PDF SHA-256 <code style={{ overflowWrap: "anywhere" }}>{pin.agreement.sha256}</code></p>}
    </aside>
    <NativePublication content={pin.content} profile={pin.profile} />
  </>;
}
