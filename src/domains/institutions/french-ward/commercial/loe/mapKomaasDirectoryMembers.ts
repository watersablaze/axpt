/** Deployment-owned assignments from directory slots to admitted member IDs.
 * Display labels and browser input do not participate in this association. */
export function mapKomaasDirectoryMembers<T extends { id: string }>(
  configuration: string | undefined, qualifiedMembers: readonly T[],
) {
  let supplied: unknown;
  try {
    supplied = JSON.parse(configuration ?? "{}");
  } catch {
    return [];
  }
  if (!supplied || typeof supplied !== "object" || Array.isArray(supplied)) return [];
  const entries = Object.entries(supplied);
  if (entries.some(([slot, id]) => !/^asset-0[1-5]$/.test(slot) ||
      typeof id !== "string" || !id || id.trim() !== id || /^(asset|royal)-\d+$/.test(id))) return [];
  if (new Set(entries.map(([, id]) => id)).size !== entries.length) return [];

  return entries.flatMap(([displayEntryId, id]) => {
    const matches = qualifiedMembers.filter(member => member.id === id);
    return matches.length === 1 ? [{ displayEntryId, member: matches[0] }] : [];
  });
}
