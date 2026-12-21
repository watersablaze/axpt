"use client";
import { put } from "@vercel/blob/client";
import { useEffect,useState,useRef } from "react";
import { credentialPattern, formats, parseFile } from "@/domains/institutions/french-ward/document-drop/contract";
import DocumentDropzone from "@/components/documents/DocumentDropzone";
import styles from "./drop.module.css";
type Item={id:string;file:File;status:string;progress:number;received:boolean;rejected?:boolean;details?:{id:string;name:string;size:number;context:string;notes:string}};
export default function DropClient({administrative=false,administrativeContextId=null,institutional=false}:{administrative?:boolean;administrativeContextId?:string|null;institutional?:boolean}={}){
  const [secret,setSecret]=useState("");
  const [ready,setReady]=useState(administrative);
  const [message,setMessage]=useState(administrative?"":institutional?"Open your private AXPT reception link.":"Open your private French-Ward link.");
  const [institution,setInstitution]=useState<{reference:string;name:string;capacity:string;recipientName:string}|null>(null);
  const [files,setFiles]=useState<Item[]>([]);
  const [context,setContext]=useState("");
  const [notes,setNotes]=useState("");
  const [contextOpen,setContextOpen]=useState(false);
  const [removedRejected,setRemovedRejected]=useState(0);
  const [busy,setBusy]=useState(false);
  const guard=useRef(false);
  const intakeContext=useRef<string|null>(administrative?administrativeContextId:null);
  const [cancelled,setCancelled]=useState(false);
  async function call(key:string,data:Record<string,unknown>){
    const endpoint=administrative?"/api/admin/french-ward/document-inbox/intake":institutional?"/api/document-drop":"/api/french-ward/drop";
    const headers:Record<string,string>={"Content-Type":"application/json"};
    if(!administrative)headers.Authorization="Bearer "+key;
    const body=administrative&&data.operation!=="open"?{...data,contextId:intakeContext.current}:data;
    const r=await fetch(endpoint,{method:"POST",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",credentials:administrative?"same-origin":"omit",headers,body:JSON.stringify(body)});
    if(!r.ok)throw Error("Not confirmed");
    return r.json();
  }
  async function confirm(id:string){
    for(let n=0;n<3;n++){
      const result=await call(secret,{operation:"finalize",id});
      if(typeof result.retryAfterMs!=="number")return result;
      if(n===2)throw Error("Recovery busy");
      await new Promise<void>(r=>setTimeout(r,Math.min(5000,Math.max(100,result.retryAfterMs))+100));
    }
    throw Error("Recovery busy");
  }
  useEffect(()=>{
    if(administrative)return;
    const token=window.location.hash.slice(1);
    if(window.location.hash)window.history.replaceState(null,"",window.location.pathname);
    if(credentialPattern.test(token))setSecret(token);
  },[administrative]);
  useEffect(()=>{
    if(administrative||!secret)return;
    let active=true;
    call(secret,{operation:"check"}).then(result=>{
      if(!active)return;
      if(institutional){
        const c=result.institution;
        if(!result.available||!c||!["reference","name","capacity","recipientName"].every(k=>typeof c[k]==="string"&&c[k].length>0))throw Error("Missing institutional context");
        setInstitution(c);
      }
      setReady(true);setMessage("");
    }).catch(()=>{if(active)setMessage(institutional?"This link is unavailable. Ask your AXPT administrator for a new link.":"This link is unavailable. Ask your French-Ward administrator for a new link.");});
    return ()=>{active=false;};
  },[secret,administrative,institutional]);
  const update=(id:string,change:Partial<Item>)=>setFiles(old=>old.map(x=>x.id===id?{...x,...change}:x));
  async function send(){
    if(guard.current||!ready||cancelled)return;
    guard.current=true;setBusy(true);setMessage("");
    try{
      if(administrative&&!intakeContext.current){
        try{
          const result=await call("",{operation:"open"});
          if(typeof result.id!=="string")throw Error("Missing intake context");
          intakeContext.current=result.id;
        }catch{
          setMessage("Administrative intake unavailable. Check your session or intake window.");
          return;
        }
      }
      for(const item of files.filter(x=>!x.received&&!x.rejected)){
        const details=item.details??{id:item.id,name:item.file.name,size:item.file.size,context,notes};
        update(item.id,{details,status:"Preparing",progress:0});
        try{
          parseFile(details);
          const reservation=await call(secret,{operation:"reserve",file:details});
          if(reservation.rejected){update(item.id,{rejected:true,status:"Rejected — select a valid replacement"});continue;}
          if(!reservation.received){
            // An existing reservation may already have an immutable stored object.
            // Never upload over an existing object or skip a non-missing verification failure.
            if(reservation.existing){
              update(item.id,{status:"Checking previous upload"});
              const prior=await confirm(item.id);
              if(prior.rejected){update(item.id,{rejected:true,status:"Rejected — select a valid replacement"});continue;}
              if(prior.received){update(item.id,{received:true,status:"Received",progress:100});continue;}
              if(!prior.uploadRequired)throw Error("Not confirmed");
            }
            if(!reservation.token)throw Error("New upload unavailable; contact the issuing administrator");
            update(item.id,{status:"Uploading"});
            try{
              await put(reservation.storageKey,item.file,{access:"private",token:reservation.token,
                contentType:reservation.mediaType,multipart:item.file.size>8*1024*1024,
                onUploadProgress:p=>update(item.id,{progress:Math.round(p.percentage)})});
            }catch{
              // A lost provider response can follow a successful immutable upload.
              // The server's bounded metadata probe distinguishes this from absence.
              update(item.id,{status:"Checking upload recovery"});
            }
            update(item.id,{status:"Confirming receipt"});
            const result=await confirm(item.id);
            if(result.rejected){update(item.id,{rejected:true,status:"Rejected — select a valid replacement"});continue;}
            if(result.uploadRequired){update(item.id,{status:"Upload not received — retry",received:false});continue;}
            if(!result.received)throw Error("Not confirmed");
          }
          update(item.id,{received:true,status:"Received",progress:100});
        }catch{update(item.id,{status:"Not confirmed — retry",received:false});}
      }
      setMessage("Files marked Received are recorded. Retry any unconfirmed file before closing this page.");
    }finally{guard.current=false;setBusy(false);}
  }
  async function cancel(){
    if(!administrative||!intakeContext.current||guard.current||cancelled)return;
    if(!window.confirm("Cancel the remaining intake window? Existing receipts remain recorded. A new window is unavailable until this one expires."))return;
    guard.current=true;setBusy(true);setMessage("");
    try{
      await call("",{operation:"cancel"});
      setCancelled(true);
      setMessage("Intake cancelled. Existing receipts remain recorded; unconfirmed files are not received.");
    }catch{setMessage("Cancellation not confirmed — retry.");}
    finally{guard.current=false;setBusy(false);}
  }
  const complete=files.length>0&&files.every(x=>x.received);
  const received=files.filter(x=>x.received).length;
  const Container=administrative?"section":"main";
  return <Container className={administrative?styles.main+" "+styles.adminIntake:styles.main}>
    {!administrative&&<header className={styles.brand}>{institutional?"AXPT":"FRENCH—WARD"} <span>{institutional?"Institutional reception":"Private delivery"}</span></header>}
    {administrative?<h2>{cancelled?"Intake cancelled":complete&&!busy?"Files received":"Add documents"}</h2>:<h1>{complete&&!busy?"Files received":"Send your files"}</h1>}
    <p>{administrative?"Private custody. Receipt does not confer inspection clearance or institutional admission.":complete&&!busy?(institutional?"Your delivery has been recorded by AXPT.":"Your delivery has been recorded by French-Ward."):(institutional?"Send documents directly into private institutional custody.":"Share documents, photos and videos directly with our team.")}</p>
    {institutional&&institution&&<section className={styles.panel}><strong>{institution.name}</strong><small>{institution.reference} · Invitation assigned to {institution.recipientName} · {institution.capacity}</small><small>Private invitation; receipt is attributed to this invitation, not proof of personal authentication.</small></section>}
    {cancelled?<p role="status">{message}</p>:!ready?<p role="status" className={styles.panel}>{message}</p>:<>
      {complete&&!busy?<section className={styles.panel}><h2>✓ {received} {received===1?"file":"files"} received</h2><p>You can close this page or send more files.</p>
        {removedRejected>0&&<p role="status">{removedRejected} rejected {removedRejected===1?"file was":"files were"} removed and not delivered.</p>}</section>:<>
      <DocumentDropzone
        className={styles.picker}
        iconClassName={styles.plus}
        disabled={busy}
        accept={Object.keys(formats).map(x=>"."+x).join(",")}
        description="Documents · Photos · Videos · ZIPs"
        onFiles={picked=>{
          if(guard.current)return;
          const valid:Item[]=[];let invalid=0;
          for(const file of picked){try{const id=crypto.randomUUID();parseFile({id,name:file.name,size:file.size});valid.push({id,file,status:"Ready",progress:0,received:false});}catch{invalid++;}}
          setFiles(old=>[...old,...valid]);setMessage(invalid?"Some files were unsupported or exceeded 250 MiB.":"");
        }}
      />
      <small>Up to 250 MiB per file. PDF, JPG, PNG, Office, ZIP, MP4 and MOV.</small>
      </>}
      {files.map(x=><section className={styles.file} key={x.id}>
        <div className={styles.fileHeading}><span className={styles.fileType} aria-hidden="true">{x.file.name.split(".").pop()?.toUpperCase()}</span><strong>{x.file.name}</strong></div>
        <small>{(x.file.size/1048576).toFixed(1)} MiB · {x.status}</small>
        {(busy || x.received)&&<progress aria-label={"Transfer progress for "+x.file.name} max={100} value={x.progress}/>}
        {x.received&&<details><summary>Receipt details</summary><small>{x.id}</small></details>}
        {!busy&&!x.received&&(!x.details||x.rejected)&&<button type="button" onClick={()=>{
          if(x.rejected)setRemovedRejected(n=>n+1);
          setFiles(old=>old.filter(f=>f.id!==x.id));
        }}>Remove</button>}
      </section>)}
      {!complete&&<><button type="button" aria-expanded={contextOpen} onClick={()=>setContextOpen(v=>!v)}> {contextOpen?"−":"+"} Add context or a message (optional)</button>
      {contextOpen&&<section className={styles.panel}><label>{institutional?"Context":"Company or transaction"}<input maxLength={200} value={context} disabled={busy} onChange={e=>setContext(e.target.value)}/></label><label>Additional notes<textarea maxLength={1000} value={notes} disabled={busy} onChange={e=>setNotes(e.target.value)}/></label></section>}
      <button className={styles.submit} disabled={busy||!files.some(x=>!x.received&&!x.rejected)} onClick={send}>{busy?"Sending…":files.some(x=>!x.received&&x.details&&!x.rejected)?"Retry remaining files":"Send files"}</button></>}
      {complete&&!busy&&<button className={styles.submit} onClick={()=>{setFiles([]);setRemovedRejected(0);setContext("");setNotes("");setMessage("");setContextOpen(false);}}>Send more files</button>}
      {!complete&&removedRejected>0&&<small>{removedRejected} rejected {removedRejected===1?"file":"files"} removed — not delivered.</small>}
      <p role="status">{!administrative&&complete&&!busy?"":message}</p>
      {administrative&&intakeContext.current&&<button type="button" disabled={busy} onClick={cancel}>Cancel remaining intake window</button>}
      <small>{complete?"Receipt confirms delivery, not documentary approval.":"Keep this page open until all files are marked Received. Receipt is not documentary approval."}</small>
    </>}
  </Container>;
}
