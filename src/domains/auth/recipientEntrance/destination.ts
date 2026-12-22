import {
  atelierRecipientPattern,
  preliminaryReviewPattern,
} from "../../instruments/atelier/paths";

/*
 * Navigation admission only.
 *
 * A permitted destination does not establish identity,
 * resource access, standing or commercial authority.
 */

const EXACT_DESTINATIONS = new Set([
  "/chambers/komaas",
  "/french-ward/profile",
  "/french-ward/profile/edition-04",
  "/french-ward/transaction-intake",
]);

export function resolveRecipientEntranceDestination(
  raw: unknown,
): string | null {
  if (
    typeof raw !== "string" ||
    raw.length > 512 ||
    !raw.startsWith("/") ||
    raw.startsWith("//") ||
    /[\\%?#\s]/.test(raw) ||
    /[\u0000-\u001f\u007f]/.test(raw) ||
    raw.split("/").some(
      segment => segment === "." || segment === "..",
    )
  ) {
    return null;
  }

  const path =
    raw === "/transaction-intake"
      ? "/french-ward/transaction-intake"
      : raw;

  if (EXACT_DESTINATIONS.has(path)) {
    return path;
  }

  if (
    /^\/studio-room\/[A-Z0-9][A-Z0-9-]{2,79}$/.test(path) ||
    /^\/french-ward\/loe-intake\/LOE-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(path) ||
    (
      !path.startsWith("/admin") &&
      !path.startsWith("/api") &&
      (
        atelierRecipientPattern.test(path) ||
        preliminaryReviewPattern.test(path)
      )
    )
  ) {
    return path;
  }

  return null;
}
