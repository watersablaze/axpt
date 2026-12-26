import "server-only";
import { PrismaClient } from "@axpt/source-authority-join";

let client: PrismaClient | undefined;
let boundUrl: string | undefined;

function connectionPrincipal(value: string): string {
  const parsed = new URL(value);
  if ((parsed.protocol !== "postgresql:" && parsed.protocol !== "postgres:") ||
      !parsed.hostname || !parsed.username || !parsed.pathname ||
      parsed.pathname === "/") throw Error("Invalid connection");
  return decodeURIComponent(parsed.username);
}

/** Document custody uses only its configured restricted runtime.
 * No shared client fallback, migration connection or credential log.
 * Effective server-side role/grant correspondence is a release gate.
 */
export function getDocumentDropPrisma(): PrismaClient {
  const url = process.env.AXPT_DOCUMENT_DROP_DATABASE_URL;
  const applicationUrl = process.env.DATABASE_URL;
  try {
    if (!url || !applicationUrl ||
        connectionPrincipal(url) === connectionPrincipal(applicationUrl)) {
      throw Error("Invalid connection");
    }
    if (client) {
      if (boundUrl !== url) throw Error("Connection changed");
      return client;
    }
    client = new PrismaClient({datasources: {db: {url}}, log: []});
    boundUrl = url;
    return client;
  } catch {
    throw Error("Document reception database unavailable");
  }
}
