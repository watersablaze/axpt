"use client";

import ManifestoScroll from "../../../chambers/komaas/manifesto/ManifestoScroll";
import { manifestoEdition } from "../../../chambers/komaas/manifesto/manifestoEdition";
import { useEffect, useRef, useState } from "react";
import { ExpressionReceipt, ReceptionThreshold } from "../../../chambers/komaas/manifesto/ReceptionPresentation";
import { LoeInstrument } from "../LoeInstrument";
import { LoeIntakeForm } from "../LoeIntakeForm";

import styles from "./recipient-entrance.module.css";

const guidance = {
  expired: "This invitation has expired. Ask your French-Ward reviewer for a new invitation.",
  revoked: "This invitation has been revoked. Contact your French-Ward reviewer.",
  invalid: "The credential and signed-in account could not be verified together. Check the credential and make sure you are using the account that received the invitation.",
  signIn: "Your session could not be verified. Sign in again with the account that received the invitation.",
  unavailable: "The invitation could not be opened. Contact your French-Ward reviewer if the issue persists.",
} as const;
type Invitation = { ok: true; reference: string; organization: string; recipientEmail: string; recipientName: string; manifestoPathway: boolean; manifesto?: { manuscript: string; draftKey: string } };
type OpenInvitation = (credential: string, confirmation?: { principles: number[]; confirmed: boolean }) => Promise<Invitation | { ok: false; reason: keyof typeof guidance }>;

type DeliveredEntrance = () => Promise<
  { result: Awaited<ReturnType<OpenInvitation>>; credential?: string } | null
>;

export default function LoeRecipientClient({
  openInvitation, openDeliveredInvitation, hasDeliveredCredential = false,
}: {
  openInvitation: OpenInvitation;
  openDeliveredInvitation?: DeliveredEntrance;
  hasDeliveredCredential?: boolean;
}) {
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [credential, setCredential] = useState("");
  const [receipt, setReceipt] = useState<{ reference: string; submittedAt: number | null } | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<keyof typeof guidance | null>(null);
  const automaticAttempt = useRef(false);
  const [automaticPending, setAutomaticPending] = useState(hasDeliveredCredential);

  useEffect(() => {
    if (!hasDeliveredCredential || !openDeliveredInvitation ||
        automaticAttempt.current) return;
    automaticAttempt.current = true;
    setPending(true);

    void openDeliveredInvitation().then(delivered => {
      if (!delivered) return;
      if (delivered.result.ok && delivered.credential) {
        setCredential(delivered.credential);
        setInvitation(delivered.result);
      } else if (!delivered.result.ok) {
        setFailure(delivered.result.reason);
      }
    }).catch(() => {
      setFailure("unavailable");
    }).finally(() => {
      setPending(false);
      setAutomaticPending(false);
    });
  }, [hasDeliveredCredential, openDeliveredInvitation]);

  if (automaticPending) return <ReceptionThreshold>
    <p role="status">Verifying your private invitation…</p>
  </ReceptionThreshold>;

  if (receipt && invitation?.manifestoPathway) return <ExpressionReceipt justSubmitted
    receipt={{ reference: receipt.reference, submittedAt: receipt.submittedAt, institution: invitation.organization, submittedBy: invitation.recipientName }} />;
  if (receipt) return <LoeInstrument><section className={styles.entrance} role="status">
      <h2>Letter of Expression received</h2>
      <p>Receipt <strong>{receipt.reference}</strong></p>
      <p>French-Ward has received your submission for institutional review.</p>
    </section></LoeInstrument>;

  if (invitation?.manifesto) {
    return <>
      {failure && <p role="alert">{guidance[failure]}</p>}
      <ManifestoScroll welcome={{ institution: invitation.organization, representative: invitation.recipientName }} edition={manifestoEdition(invitation.manifesto.manuscript)} draftKey={invitation.manifesto.draftKey}
        confirm={async form => {
          setFailure(null);
          try {
            const result = await openInvitation(credential, {
              principles: form.getAll("principle").map(Number),
              confirmed: form.get("finalConfirmation") === "yes",
            });
            if (result.ok) setInvitation(result);
            else setFailure(result.reason);
          } catch { setFailure("unavailable"); }
        }} />
    </>;
  }

  if (invitation) {
    return <LoeInstrument><LoeIntakeForm
      context={{
        id: invitation.reference, organization: invitation.organization,
        commodity: "Natural resources", coordinationSource: "Komaas Network",
        partnership: "the Komaas–French-Ward partnership",
      }}
      values={values}
      onChange={setValues}
      recipientEmail={invitation.recipientEmail}
      protectedSubmit={async particulars => {
        const path = "/api/french-ward/loe/" + encodeURIComponent(invitation.reference) + "/submit";
        const request = (payload: object) => fetch(path, {
          method: "POST", credentials: "same-origin", cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ credential, ...payload }),
        });
        const confirmed = async (response: Response) => {
          if (!response.ok) return false;
          const data = await response.json();
          if (typeof data?.reference !== "string" || !data.reference.startsWith("LOE-SUB-")) return false;
          setCredential("");
          const timestamp = typeof data.submittedAt === "number" ? data.submittedAt
            : typeof data.submittedAt === "string" ? Date.parse(data.submittedAt) : NaN;
          setReceipt({ reference: data.reference, submittedAt: Number.isFinite(timestamp) ? timestamp : null });
          return true;
        };
        const response = await request({ particulars }).catch(() => null);
        if (response && await confirmed(response).catch(() => false)) return;
        if (response?.status === 422) throw new Error("Review the particulars and make sure the recipient email matches your signed-in account.");
        if (response?.status === 401) throw new Error("Your session ended. Sign in again with the invited account.");
        const lookup = await request({ checkReceipt: true }).catch(() => null);
        if (lookup && await confirmed(lookup).catch(() => false)) return;
        const status = await lookup?.json().catch(() => null);
        if (status?.error === "LOE_RECEIPT_NOT_FOUND") {
          throw new Error("No receipt was found. Reopen the invitation before trying again.");
        }
        throw new Error("We could not confirm a receipt. Contact your French-Ward reviewer before submitting again.");
      }}
    /></LoeInstrument>;
  }

  return <ReceptionThreshold><form className={styles.entrance} onSubmit={async event => {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const credential = new FormData(form).get("credential");
    if (typeof credential !== "string") return;
    setPending(true);
    setFailure(null);
    try {
      const result = await openInvitation(credential.trim());
      form.reset();
      if (result.ok) {
        setCredential(credential.trim());
        setInvitation(result);
      }
      else setFailure(result.reason);
    } catch {
      setFailure("unavailable");
    } finally {
      setPending(false);
    }
  }}>
    <p id="loe-entrance-help">Enter the private credential from your invitation message.</p>
    <label htmlFor="loe-credential">Private invitation credential</label>
    <input id="loe-credential" name="credential" type="password" autoComplete="off"
      aria-describedby="loe-entrance-help" aria-invalid={failure === "invalid"} required />
    <button type="submit" disabled={pending}>{pending ? "Checking…" : "Enter your invitation"}</button>
    {failure && <p role="alert">{guidance[failure]}</p>}
  </form></ReceptionThreshold>;
}
