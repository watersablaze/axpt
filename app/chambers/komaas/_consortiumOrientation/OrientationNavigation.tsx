"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { KOMAAS_ORIENTATION_PATH, KOMAAS_ORIENTATION_LOGIN } from "@/domains/institutional-access/komaasOrientationEdition01";

export const CHAPTERS = ["Welcome", "Our Charge", "Eco-Nommo", "Chamber System", "Institutional Journey", "Commercial Participation", "Commencement", "Next Steps"] as const;
const displayNumber = (value: number) => String(value).padStart(2, "0");
const href = (pathname: string | null, chapter: number) => `${pathname === KOMAAS_ORIENTATION_PATH ? KOMAAS_ORIENTATION_PATH : "/chambers/komaas"}?consortiumOrientation=${chapter}`;

export function OrientationJump({ chapter, children }: { chapter: number; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  return <button type="button" onClick={() => router.push(href(pathname, chapter))}>{children}</button>;
}

export function OrientationNavigation({ chapter, children, footnote }: { chapter: number; children: ReactNode; footnote: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [exitState, setExitState] = useState<
    "idle" | "pending" | "unconfirmed"
  >("idle");
  const internalReader = pathname === KOMAAS_ORIENTATION_PATH;

  async function signOut() {
    if (!internalReader || exitState !== "idle") return;
    setExitState("pending");
    try {
      const response = await fetch("/api/auth/clear-session", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok || result.success !== true) {
        throw new Error("Session termination not confirmed");
      }
      window.location.replace(KOMAAS_ORIENTATION_LOGIN);
    } catch {
      setExitState("unconfirmed");
    }
  }
  function navigate(next: number) {
    if (next < 0 || next >= CHAPTERS.length || next === chapter) return;
    startTransition(() => router.push(href(pathname, next)));
  }
  useEffect(() => { window.scrollTo({ top: 0, behavior: "auto" }); }, [chapter]);
  if (exitState === "unconfirmed") return (
    <main role="alert" className="mx-auto max-w-xl p-6">
      <h1>Sign-out could not be confirmed</h1>
      <p>Close this window and contact AXPT administration
        to confirm session termination.</p>
    </main>
  );
  return <div className="komaas-consortium-folio">
    <div className="shell">
      <aside className="rail">
        <div className="rail-inner">
          <div className="identity"><b>KOMAAS</b><span className="desktop-identity">Consortium network · Orientation</span><span className="mobile-identity">Orientation · Edition 01</span></div>
          <nav className="mobile-chapter-nav" aria-label="Mobile orientation chapters">
            <button type="button" aria-label="Previous chapter" disabled={chapter === 0 || pending} onClick={() => navigate(chapter - 1)}>←</button>
            <div className="mobile-chapter-field">
              <span aria-hidden="true" className="mobile-chapter-number">{displayNumber(chapter)}</span>
              <select aria-label="Select orientation chapter" value={chapter} disabled={pending} onChange={event => navigate(Number(event.currentTarget.value))}>
                {CHAPTERS.map((name, index) => <option key={name} value={index}>{name}</option>)}
              </select>
            </div>
            <button type="button" aria-label="Next chapter" disabled={chapter === CHAPTERS.length - 1 || pending} onClick={() => navigate(chapter + 1)}>→</button>
          </nav>
          <nav aria-label="Orientation chapters" className="rail-nav">
            {CHAPTERS.map((name, index) => <button key={name} type="button" className="study-btn" data-chapter={index} aria-current={index === chapter ? "true" : "false"} onClick={() => navigate(index)}><span className="letter">{displayNumber(index)}</span>{name}</button>)}
          </nav>
          <div className="rail-foot">French-Ward × Komaas<br />Edition 01 · January 2027<br />Internal orientation</div>
          {internalReader && (
            <button
              className="orientation-signout"
              type="button"
              disabled={exitState !== "idle" || pending}
              onClick={signOut}
            >
              {exitState === "pending" ? "Signing out…" : "Sign out"}
            </button>
          )}
        </div>
      </aside>
      <div className="content">
        <header className="bar"><span className="micro">Foundational &amp; operational orientation</span><span className="part">EDITION 01 / 2027</span></header>
        <main aria-busy={pending}>{children}<p className="footnote">{footnote}</p></main>
        <footer className="pager"><div className="wrap pager-inner">
          <button type="button" disabled={chapter === 0 || pending} onClick={() => navigate(chapter - 1)}>← Previous</button>
          <div className="pager-status"><span aria-live="polite">{displayNumber(chapter)} / 07</span><progress aria-label="Orientation progress" max={7} value={chapter} /></div>
          <button type="button" disabled={chapter === 7 || pending} onClick={() => navigate(chapter + 1)}>Next →</button>
        </div></footer>
      </div>
    </div>
  </div>;
}
