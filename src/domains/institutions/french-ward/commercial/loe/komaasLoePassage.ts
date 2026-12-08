import type { KomaasLoeMatter } from "./loeApplicationContract";

export function komaasLoePassage(matter: KomaasLoeMatter) {
  const receipts = matter.receipts ?? [];
  if (receipts.some(row => row.submission)) return "received";
  if (receipts.some(row => row.invitation && !row.invitationStatus)) return "recipient";
  if (receipts.some(row => !row.invitation && row.nominationState !== "DECLINED" && row.nominationState !== "WITHDRAWN")) return "review";
  if (matter.canNominate && !receipts.length) return "nominate";
  return "inactive";
}
