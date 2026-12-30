"use client";

import { useId, useRef, useState } from "react";
export type Specimen = { n: number; title: string; caption: string; short: string; src: string };
const number = (index: number) => String(index + 1).padStart(2, "0");

export function OrientationGallery({ heading, assets }: { heading: string; assets: readonly Specimen[] }) {
  const [index, setIndex] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const current = assets[Math.min(index, assets.length - 1)];
  if (!current) return null;
  const multiple = assets.length > 1;
  const step = (offset: number) => setIndex(i => Math.max(0, Math.min(assets.length - 1, i + offset)));
  const close = () => dialog.current?.close();
  return <figure className="gallery" data-assets={assets.map(item => item.n).join(",")}>
    <div className="gallery-head"><div className="gallery-heading"><span className="walkthrough-label">{multiple ? "Process walkthrough" : "Interface snapshot"}</span><strong>{heading}</strong></div><span className="gallery-index" aria-live="polite">{multiple ? `${number(index)} / ${number(assets.length - 1)}` : ""}</span></div>
    <div className="gallery-stage"><span className="stage-index">{multiple ? `View ${number(index)}` : "Interface"}</span><strong className="capture-title">{current.title}</strong></div>
    <div className="capture-frame"><button type="button" className="capture" aria-label={`Enlarge ${current.title}`} onClick={() => dialog.current?.showModal()}><img src={current.src} alt={current.title} decoding="async" /><span className="enlarge-tag">⤢ Enlarge screenshot</span></button></div>
    <figcaption className="gallery-note"><p className="capture-caption">{current.caption}</p><small className="capture-disclosure">Synthetic interface specimen · not a live access screen.</small><div className="gallery-actions">
      {multiple && <button type="button" className="image-prev" aria-label="Previous view" disabled={index === 0} onClick={() => step(-1)}>← Previous</button>}
      <small className="capture-count" aria-live="polite">{multiple ? current.short : "Select screenshot to enlarge"}</small>
      {multiple && <button type="button" className="image-next" aria-label="Next view" disabled={index === assets.length - 1} onClick={() => step(1)}>Next →</button>}
    </div></figcaption>
    {multiple && <div className="process-nav"><div className="micro">Process walkthrough</div><div className="gallery-views" role="group" aria-label="Choose a process view" data-count={assets.length}>{assets.map((item, i) => <button key={item.n} type="button" className="viewBtn" aria-label={`View ${item.title}`} aria-pressed={i === index} onClick={() => setIndex(i)}><span className="step-num">{number(i)}</span><span>{item.short}</span></button>)}</div></div>}
    <dialog ref={dialog} aria-labelledby={titleId} onClick={event => { if (event.target === event.currentTarget) close(); }} onKeyDown={event => { if (event.key === "ArrowLeft") { event.preventDefault(); step(-1); } else if (event.key === "ArrowRight") { event.preventDefault(); step(1); } }}>
      <div className="modal-head"><button type="button" aria-label="Previous image" disabled={index === 0} onClick={() => step(-1)}>←</button><strong id={titleId}>{current.title}</strong><button type="button" aria-label="Next image" disabled={index === assets.length - 1} onClick={() => step(1)}>→</button><button type="button" onClick={close}>Close ×</button></div>
      <img src={current.src} alt={current.title} /><p>{current.caption} · Synthetic specimen</p><p className="modal-index">View {index + 1} of {assets.length}</p>
    </dialog>
  </figure>;
}
