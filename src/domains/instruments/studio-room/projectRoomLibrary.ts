export type RoomPublicationPin =
  | Readonly<{ kind: "instrument-edition"; versionId: string; sourceDigest?: string }>
  | Readonly<{ kind: "profile-edition" | "tov-revision"; revisionDigest: string }>;

export type RoomLibraryEntry = Readonly<{ position: number; publication: RoomPublicationPin }>;
export type AuthorizedPublication = Readonly<{ title: string; reference: string; edition: string; readerPath: string }>;

function key(pin: RoomPublicationPin) {
  if (pin.kind === "instrument-edition" && /^[a-z0-9]{20,32}$/.test(pin.versionId) &&
      (pin.sourceDigest === undefined || /^[a-f0-9]{64}$/.test(pin.sourceDigest))) return "edition:" + pin.versionId;
  if ((pin.kind === "profile-edition" || pin.kind === "tov-revision") &&
    /^[a-f0-9]{64}$/.test(pin.revisionDigest)) return pin.kind + ":" + pin.revisionDigest;
  throw new Error("Invalid exact publication pin");
}

export function orderRoomLibrary(entries: readonly RoomLibraryEntry[]) {
  const positions = new Set<number>();
  const targets = new Set<string>();
  for (const entry of entries) {
    const target = key(entry.publication);
    if (!Number.isSafeInteger(entry.position) || entry.position < 1 ||
      positions.has(entry.position) || targets.has(target)) throw new Error("Invalid Room library order");
    positions.add(entry.position);
    targets.add(target);
  }
  return [...entries].sort((a, b) => a.position - b.position);
}

/**
 * The caller must authorize this Room and bind its canonical edition adapters
 * to the authenticated recipient. Each adapter must verify the exact pin,
 * current release state and applicable access before returning display data.
 */
export async function projectRoomLibrary<T>(
  authorizeRoom: () => Promise<T | null>,
  loadEntries: () => Promise<readonly RoomLibraryEntry[]>,
  resolveAuthorizedPublication: (pin: RoomPublicationPin, recipient: T) => Promise<AuthorizedPublication | null>,
): Promise<AuthorizedPublication[] | null> {
  const recipient = await authorizeRoom();
  if (recipient === null) return null;

  const entries = orderRoomLibrary(await loadEntries());
  const library: AuthorizedPublication[] = [];
  for (const { publication } of entries) {
    const item = await resolveAuthorizedPublication(publication, recipient);
    if (!item) continue;
    if (!/^\/(?!\/)[a-zA-Z0-9/_-]+$/.test(item.readerPath)) throw new Error("Invalid canonical reader path");
    const { title, reference, edition, readerPath } = item;
    library.push({ title, reference, edition, readerPath });
  }
  return library;
}
