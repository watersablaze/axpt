"use client";
import { useState } from "react";
import type { NativePayload } from "@/domains/instruments/atelier/nativeContent";
import NativePublication from "../../../../../instruments/review/[id]/[edition]/NativePublication";
import canvas from "./canvas.module.css";

type Snapshot = {
  revision: number; digest: string; profile: "EDITORIAL" | "FORMAL" | "DOCUMENTARY";
  content: NativePayload; grants: number; active: number; revoked: number;
};
export default function HistoricalRevisions({ snapshots }: { snapshots: Snapshot[] }) {
  const [selected, setSelected] = useState("");
  const item = snapshots.find(snapshot => selected === snapshot.revision + ":" + snapshot.digest + ":" + snapshot.profile);
  if (!snapshots.length) return null;
  return <>
    <label>Examine historical revision <select value={selected} onChange={event => setSelected(event.target.value)}>
      <option value="">Select a verified snapshot</option>
      {snapshots.map(snapshot => <option key={snapshot.revision + ":" + snapshot.digest + ":" + snapshot.profile}
        value={snapshot.revision + ":" + snapshot.digest + ":" + snapshot.profile}>
        Revision {snapshot.revision} · {snapshot.profile} · {snapshot.digest.slice(0, 12)}
      </option>)}
    </select></label>
    {item && <article className={canvas.reviewCard}>
      <h3>Historical revision {item.revision} · Read only</h3>
      <p>Verified review snapshot · Native SHA-256 <code>{item.digest}</code></p>
      <p>{item.grants} recorded grants · {item.active} authorized · {item.revoked} revoked · {item.grants - item.active - item.revoked} expired</p>
      <div className={canvas.historyPaper}><NativePublication content={item.content} profile={item.profile} embedded /></div>
    </article>}
  </>;
}
