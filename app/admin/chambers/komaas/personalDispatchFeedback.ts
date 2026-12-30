// Presentation only. The authenticated route owns all dispatch authority.
export function personalDispatchFeedback(status: number, payload: unknown): string {
  const outcome = payload && typeof payload === "object" && "outcome" in payload
    ? (payload as { outcome?: unknown }).outcome
    : undefined;
  if (status === 200 && outcome === "PROVIDER_ACCEPTED")
    return "Private entrance correspondence accepted by the provider. Delivery is not confirmed.";
  if (status === 202 && outcome === "DELIVERY_UNKNOWN")
    return "Delivery could not be confirmed. Do not resend until the standing has been reviewed.";
  if (status === 503 && (outcome === "DISABLED" || outcome === "TRANSPORT_UNAVAILABLE"))
    return "Personal correspondence is unavailable in the current configuration.";
  if (status === 409 && outcome === "RETIREMENT_UNCONFIRMED")
    return "Dispatch and link retirement could not be confirmed. Review before any further action.";
  if (status === 409 && outcome === "DELIVERY_FAILED")
    return "Correspondence was not accepted. Refresh and review before retrying.";
  return "Personal entrance dispatch was not confirmed. Refresh and review before retrying.";
}

export async function requestPersonalDispatch(transport: typeof fetch = fetch): Promise<string> {
  try {
    const response = await transport("/api/admin/instruments/komaas/foundational-participation", {
      method: "POST",
      credentials: "same-origin",
      redirect: "error",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ person: "komana", action: "DISPATCH" }),
    });
    return personalDispatchFeedback(response.status, await response.json().catch(() => null));
  } catch {
    return personalDispatchFeedback(0, null);
  }
}
