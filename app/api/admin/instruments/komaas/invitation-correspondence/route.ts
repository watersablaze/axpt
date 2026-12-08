import { requireChambersAdministrator } from "../../../../../admin/chambers/requireChambersAdministrator";
import { isSameOriginMutation } from "@/domains/auth/isSameOriginMutation";
import { dispatchKomaasInvitation } from "@/domains/instruments/access/dispatchKomaasInvitation";
import { parseChamberDraft } from "@/domains/instruments/access/komaasInvitationEmail";

const headers = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return Response.json({ error: "Invalid origin" }, { status: 403, headers });
  const actor = await requireChambersAdministrator();
  const sessionId = actor.sessionId;
  if (!sessionId) return Response.json({ error: "Unauthorized" }, { status: 403, headers });
  const body = await request.json().catch(() => null);
  if (!body || (body.person !== "komana" && body.person !== "jamal") ||
      typeof body.invitationId !== "string" || !body.invitationId || body.invitationId.length > 191 ||
      body.confirmed !== true) return Response.json({ error: "Confirmation required" }, { status: 400, headers });
  let draft;
  try { draft = parseChamberDraft(body.draft); }
  catch { return Response.json({ error: "Check the invitation draft" }, { status: 400, headers }); }
  try {
    const result = await dispatchKomaasInvitation({ userId: actor.userId, sessionId }, body.person, body.invitationId, draft, async () => {
      const current = await requireChambersAdministrator();
      return current.userId === actor.userId && current.sessionId === sessionId;
    });
    return Response.json(result, { status: result.standing === "NOT_SENT" ? 409 : 200, headers });
  } catch {
    return Response.json({ error: "Dispatch could not be confirmed. Check recorded delivery standing." }, { status: 503, headers });
  }
}
