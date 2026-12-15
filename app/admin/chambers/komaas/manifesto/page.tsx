import { manifestoEdition } from "../../../../chambers/komaas/manifesto/manifestoEdition";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { notFound } from "next/navigation";
import ManifestoScroll from "../../../../chambers/komaas/manifesto/ManifestoScroll";
import { requireChambersAdministrator } from "../../requireChambersAdministrator";

export const dynamic = "force-dynamic";

const reviewDigest = "d7f5a459b0bdc3b6c2eec0f0d84dfd7f70acc6f3153866fb20fce8aceec84088";

export default async function ManifestoPreviewPage() {
  await requireChambersAdministrator();
  const path = process.env.ECN_MANIFESTO_REVIEW_PATH;
  if (!path) notFound();
  const bytes = await readFile(path).catch(() => null);
  if (!bytes || createHash("sha256").update(bytes).digest("hex") !== reviewDigest) notFound();

  return <ManifestoScroll edition={manifestoEdition(bytes.toString("utf8"))} />;
}
