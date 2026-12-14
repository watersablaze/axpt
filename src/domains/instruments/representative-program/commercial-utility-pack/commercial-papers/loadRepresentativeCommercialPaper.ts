import { tovRevision04Available } from "@/domains/institutions/french-ward/tovStanding";
import {resolveTovPublication} from "../../../../institutions/french-ward/tovRepresentativeCopy";
import type { PrismaClient } from "@prisma/client";
import { commercialPapers, commercialPaperPinMatches } from "./catalog";

/** Routes also evaluate the canonical CUP consumption contract before invoking this loader. */
export async function loadRepresentativeCommercialPaper(input: {
  client: Pick<PrismaClient, "commercialUtilityPackResourceRelease">;
  userId: string; resourceReleaseId: string; requireTransmission?: boolean;
}) {
  const userId = input.userId.trim(), resourceReleaseId = input.resourceReleaseId.trim();
  if (!userId || !resourceReleaseId || resourceReleaseId.length > 191) return null;
  let papers: ReturnType<typeof commercialPapers>;
  try { papers = commercialPapers(); } catch { return null; }
  const resource = await input.client.commercialUtilityPackResourceRelease.findFirst({where: {
    id: resourceReleaseId, module: "DOCUMENTS", resourceType: "STRUCTURED_CONTENT",
    resourceId: {in: papers.map(paper => paper.reference)}, state: "RELEASED", canView: true,
    ...(input.requireTransmission ? {canTransmit: true} : {}),
    package: {version: 1, audience: "REPRESENTATIVE", state: {in: ["PREPARING", "CURRENT"]},
      releaseState: {in: ["PARTIAL", "RELEASED"]}, participant: {userId},
      modules: {some: {module: "DOCUMENTS", state: "RELEASED"}}},
  }, select: {resourceId: true, metadata: true}});
  if (!resource) return null;
  const paper = papers.find(candidate => candidate.reference === resource.resourceId);
  if(!paper || !commercialPaperPinMatches(resource.metadata,paper))return null;
  if(paper.key!=="TRANSACTION_OVERVIEW")return paper;
  const publication=resolveTovPublication(resource.metadata);
  if(!publication || (publication.copy && (publication.copy.resourceReleaseId!==resourceReleaseId || publication.copy.representativeUserId!==userId)))return null;
  if (publication.publicationRevision === 4 && !await tovRevision04Available()) return null;
  return {...paper,publicationHash:publication.publicationHash,publicationHtml:publication.html,publicationRevision:publication.publicationRevision};
}
