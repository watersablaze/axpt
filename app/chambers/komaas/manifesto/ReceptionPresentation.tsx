"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { custodialPassageImage } from "@/domains/institutions/french-ward/commercial/loe/loeCorrespondence";
import styles from "./ReceptionPresentation.module.css";

const sky = [[8,42],[18.5,29],[29,35],[39.5,18],[50,25],[60.5,13],[71,21],[81.5,11],[92,26]];
const links = [[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[6,7],[7,8],[0,3],[1,4],[3,6],[4,7],[6,8]];
const heights = [23,27,31,35,39,43,47,51,55];

export function LivingPillars({ movement = false, acknowledged = [], selection }: {
  movement?: boolean;
  selection?: readonly number[];
  acknowledged?: readonly number[];
}) {
  const id = useId();
  return <svg aria-hidden="true" focusable="false" className={movement ? styles.movement : styles.pillars} viewBox="0 0 100 80">
    <defs><linearGradient id={id + "-mineral"}><stop stopColor="#777e68"/><stop offset=".55" stopColor="#c5c2a9"/><stop offset="1" stopColor="#898b72"/></linearGradient></defs>
    <g stroke="#a5a58d" strokeWidth=".24" opacity=".8">{links.map(([a,b]) => <line key={`${a}-${b}`} x1={sky[a][0]} y1={sky[a][1]} x2={sky[b][0]} y2={sky[b][1]}/>)}</g>
    {sky.map(([x,y],i) => <circle key={i} cx={x} cy={y} r=".65" fill={acknowledged.includes(i+1) ? "#d4c6b0" : "#898b72"}/>)}
    <path d="M4 69 H96" stroke="#b6a38a" strokeWidth=".3"/>
    {heights.map((h,i) => { if (selection && !selection.includes(i+1)) return null; const x=8+i*10.5; const y=69-h*.65; return <g key={i} opacity={acknowledged.includes(i+1) ? 1 : .65}><rect x={x-1.1} y={y} width="2.2" height={69-y} fill={`url(#${id}-mineral)`}/><rect x={x-1.9} y={y-.6} width="3.8" height=".7" fill="#898b72"/><text x={x} y="75" textAnchor="middle" fontSize="2.5" fill="currentColor">{["I","II","III","IV","V","VI","VII","VIII","IX"][i]}</text></g>; })}
  </svg>;
}

export function ReceptionThreshold({ children }: { children: ReactNode }) {
  return (
    <section className={styles.threshold} aria-labelledby="ecn-entrance-title">
      <div className={styles.thresholdArt}>
        <p className={styles.signature}>Komaas × French-Ward</p>
        <img src={custodialPassageImage} width={480} height={320} alt="" className={styles.passageEmblem} />
      </div>
      <div className={styles.thresholdContent}>
        <p className={styles.entranceLabel}>Secure entrance</p>
        <h1 id="ecn-entrance-title">Your institutional invitation</h1>
        <p>Continue with the AXPT account named in your invitation.</p>
        {children}
      </div>
    </section>
  );
}

type Receipt = {
  reference: string;
  institution: string;
  submittedBy: string;
  submittedAt?: number | null;
};

export function ExpressionReceipt({ receipt, justSubmitted = false, onContinue }: {
  receipt: Receipt;
  justSubmitted?: boolean;
  onContinue?: () => void;
}) {
  const [animate, setAnimate] = useState(false);

  useEffect(() => {
    if (!justSubmitted || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const key = `ecn:affirmed:${receipt.reference}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      return;
    }
    setAnimate(true);
  }, [justSubmitted, receipt.reference]);

  return (
    <section className={styles.receipt} aria-labelledby="ecn-receipt-title">
      <div className={styles.receiptInner}>
        <header className={styles.receiptHeader}>Komaas · French-Ward <span>03 / Institutional reception</span></header>
        <p className={styles.signature}>Institutional reception · Submission confirmation</p>
        <svg className={animate ? styles.animatedSeal : styles.seal} aria-hidden="true" viewBox="0 0 100 100">
          <path className={styles.ring} pathLength="1" d="M 26.2 77 A 36 36 0 1 1 80.4 69.3" />
          <path className={styles.ring} pathLength="1" d="M 76.1 74.8 A 36 36 0 0 1 34.1 82.3" />
          {heights.map((_, index) => {
            const angle = -Math.PI / 2 + (index * 2 * Math.PI) / 9;
            return <circle key={index} style={{ animationDelay: `${160 + index * 55}ms` }} cx={50 + 36 * Math.cos(angle)} cy={50 + 36 * Math.sin(angle)} r="1.15" />;
          })}
          <path className={styles.check} pathLength="1" d="m 35 51 11 11 21 -23" />
        </svg>
        <h1 id="ecn-receipt-title">Your Expression has been received.</h1>
        <p className={styles.welcome}>We honour the contribution your institution brings forward and welcome the continuing development of our relationship.</p>
        <h2 className={styles.recordTitle}>Record of Expression</h2>
        <dl className={styles.register}>
          <div><dt>Institution</dt><dd>{receipt.institution}</dd></div>
          {receipt.submittedAt != null && <div><dt>Reception date</dt><dd>
            <time dateTime={new Date(receipt.submittedAt).toISOString()}>
              {new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(receipt.submittedAt)}
            </time>
          </dd></div>}
          <div><dt>Standing</dt><dd>Received for review</dd></div>
          <div><dt>Submission reference</dt><dd>{receipt.reference}</dd></div>
          <div><dt>Submitted by</dt><dd>{receipt.submittedBy}</dd></div>
        </dl>
        <p className={styles.fine}>Your Expression does not constitute institutional membership, commercial acceptance or contractual commitment.</p>
        <h2>Our relationship continues.</h2>
        <p>Your Expression will inform the continuing coordination of your institution’s resources and commercial intentions through Komaas and French-Ward.</p>
        {onContinue ? <button type="button" className={styles.orientationButton} onClick={onContinue}>Enter your Institutional Relationship</button> : <p className={styles.fine}>Further communication will guide the development of this relationship.</p>}
      </div>
    </section>
  );
}
