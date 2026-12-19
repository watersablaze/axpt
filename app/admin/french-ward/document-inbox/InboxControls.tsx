"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import styles from "./inbox.module.css";
type Props={users?:{id:string;label:string}[];grants?:{id:string;recipientName:string;expiresAt:string;state:string}[];acknowledgeId?:string;reconcileId?:string};
export function InboxControls({users,grants,acknowledgeId,reconcileId}:Props){
  const router=useRouter();const [user,setUser]=useState("");const [link,setLink]=useState("");const [status,setStatus]=useState("");const [busy,setBusy]=useState(false);const [reveal,setReveal]=useState(false);
  async function command(body:unknown){
    setBusy(true);setStatus("");
    try{
      const r=await fetch("/api/admin/french-ward/document-inbox",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      if(!r.ok)throw Error("Failed");const result=await r.json();
      if(result.link){setLink(result.link);setReveal(false);setStatus("Private upload link created. Copy it now; it cannot be retrieved later.");}
      else if(result.uploadRequired===true)setStatus("Upload not yet stored — no receipt recorded.");
      else if(typeof result.retryAfterMs==="number")setStatus("Recovery check busy — retry shortly.");
      else if(result.rejected===true)setStatus("Rejected — no receipt recorded.");
      else if(result.received===true)setStatus("Receipt confirmed.");
      else setStatus(result.changed?"Recorded.":"Already recorded or unavailable.");
      router.refresh();
    }catch{setStatus("Action not confirmed.");}finally{setBusy(false);}
  }
  if(reconcileId)return <><button disabled={busy} onClick={()=>command({operation:"reconcile",id:reconcileId})}>Check interrupted upload</button><small role="status">{status}</small></>;
  if(acknowledgeId)return <><button disabled={busy} onClick={()=>command({operation:"acknowledge",id:acknowledgeId})}>Acknowledge receipt</button><small role="status">{status}</small></>;
  return <section className={styles.file}>
    <h2>Private drop links</h2>
    <label>Recognized recipient<select value={user} onChange={e=>setUser(e.target.value)} disabled={busy} style={{color:"#eeeae3",background:"#191e1c",padding:12}}>
      <option value="">Choose recipient</option>{users?.map(u=><option key={u.id} value={u.id}>{u.label}</option>)}
    </select></label>
    <button disabled={busy||!user} onClick={()=>command({operation:"issue",userId:user})}>Create seven-day upload link</button>
    {link&&<><input readOnly type={reveal?"text":"password"} value={link} aria-label="Private upload link"/><button type="button" onClick={()=>setReveal(v=>!v)}>{reveal?"Hide link":"Reveal link"}</button><button onClick={()=>navigator.clipboard.writeText(link).then(()=>setStatus("Link copied. Send it privately.")).catch(()=>setStatus("Select and copy the link manually."))}>Copy private link</button></>}
    <p role="status">{status}</p>
    {grants?.map(g=><div className={styles.file} key={g.id}>
      <strong>{g.recipientName}</strong><small>{g.state} · Expires {g.expiresAt}</small>
      {g.state==="Active"&&<button disabled={busy} onClick={()=>{if(window.confirm("Revoke this upload link?")){setLink("");void command({operation:"revoke",id:g.id});}}}>Revoke link</button>}
    </div>)}
  </section>;
}
