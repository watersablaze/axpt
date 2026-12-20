"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { custodialPassageImage } from "@/domains/institutions/french-ward/commercial/loe/loeCorrespondence";
import styles from "./ReceptionPresentation.module.css";

const sky = [[8,31],[21,11],[33,26],[46,13],[57,38],[73,20],[91,33],[81,57],[60,65],[37,53],[19,70],[87,83]];
const links = [[0,1],[1,2],[2,3],[2,4],[4,5],[5,6],[6,7],[7,8],[8,9],[9,10],[9,4],[7,11]];
const heights = [23,34,43,51,58,65,73,81,89];

export function LivingPillars({ movement = false, acknowledged = [] }: {
  movement?: boolean;
  acknowledged?: readonly number[];
}) {
  const id = useId();
  return (
    <svg aria-hidden="true" focusable="false" className={movement ? styles.movement : styles.pillars} viewBox="0 0 100 100">
      <defs>
        <radialGradient id={id + "-sky"}>
          <stop stopColor="#a1cded" stopOpacity=".19" />
          <stop offset="1" stopColor="#4a6987" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id + "-earth"} x2="0" y2="1">
          <stop stopColor="#d8c492" stopOpacity=".85" />
          <stop offset="1" stopColor="#a5b597" stopOpacity=".03" />
        </linearGradient>
      </defs>
      <ellipse cx="66" cy="42" rx="47" ry="42" fill={`url(#${id}-sky)`} />
      <g stroke="#a2becf" strokeWidth=".13" opacity=".28">
        {links.map(([from, to]) => (
          <line key={`${from}-${to}`} x1={sky[from][0]} y1={sky[from][1]} x2={sky[to][0]} y2={sky[to][1]} />
        ))}
      </g>
      <g fill="#a9c3d0" opacity=".65">
        {sky.map(([x, y], index) => <circle key={index} cx={x} cy={y} r=".24" opacity=".54" />)}
        <circle cx="60" cy="65" r="2.8" fill={`url(#${id}-sky)`} />
        <circle cx="60" cy="65" r=".58" />
        <circle cx="63.4" cy="62.4" r=".27" opacity=".72" />
      </g>
      <path d="M7 93h85m-83 2h81" fill="none" stroke="#b4a077" strokeWidth=".48" opacity=".7" />
      {heights.map((height, index) => {
        const x = 10.5 + index * 9.9;
        const y = 93 - height * .72;
        const selected = acknowledged.includes(index + 1);
        return (
          <g key={index} opacity={selected ? 1 : .62}>
            <path d={`M${x - .83} 93 L${x - .52} ${y + .9} H${x + .52} L${x + .83} 93 Z`}
              fill={`url(#${id}-earth)`} stroke="#b4a077" strokeWidth=".22" />
            <path d={`M${x - 1.25} ${y + .8}h2.5v-.65h-2.5z`} fill="#b4a077" />
            <circle cx={x} cy={y} r={selected ? ".57" : ".33"} fill="#e5d3a2" />
          </g>
        );
      })}
    </svg>
  );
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
        <h1 id="ecn-entrance-title">Welcome to your invitation.</h1>
        <p>Sign in to AXPT using the individual account to which this invitation was addressed.</p>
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

export function ExpressionReceipt({ receipt, justSubmitted = false }: {
  receipt: Receipt;
  justSubmitted?: boolean;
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
        <p className={styles.signature}>Eco—Nommo · Komaas × French-Ward</p>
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
        <p className={styles.welcome}>We recognize your expression of intention and welcome the opportunity to explore meaningful relations founded upon integrity, reciprocity and shared purpose.</p>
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
      </div>
    </section>
  );
}
