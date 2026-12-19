"use client";
import { put } from "@vercel/blob/client";
import { useEffect,useState,useRef } from "react";
import { credentialPattern, maxFileBytes, formats, parseFile } from "@/domains/institutions/french-ward/document-drop/contract";
import styles from "./drop.module.css";
type Item={id:string;file:File;status:string;progress:number;received:boolean;rejected?:boolean;details?:{id:string;name:string;size:number;context:string;notes:string}};
export default function DropClient(){
  const [secret,setSecret]=useState("");
  const [ready,setReady]=useState(false);
  const [message,setMessage]=useState("Open your private French-Ward link.");
  const [files,setFiles]=useState<Item[]>([]);
  const [context,setContext]=useState("");
  const [notes,setNotes]=useState("");
  const [busy,setBusy]=useState(false);
  const guard=useRef(false);
  const input=useRef<HTMLInputElement>(null);
  async function call(key:string,data:unknown){
    const r=await fetch("/api/french-ward/drop",{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json",Authorization:"Bearer "+key},body:JSON.stringify(data)});
    if(!r.ok)throw Error("Not confirmed");
    return r.json();
  }
  useEffect(()=>{
    const token=window.location.hash.slice(1);
    if(credentialPattern.test(token)){setSecret(token);window.history.replaceState(null,"",window.location.pathname);}
  },[]);
  useEffect(()=>{
    if(!secret)return;
    let active=true;
    call(secret,{operation:"check"}).then(()=>{if(active){setReady(true);setMessage("");}}).catch(()=>{if(active)setMessage("This link is unavailable. Ask your French-Ward administrator for a new link.");});
    return ()=>{active=false;};
  },[secret]);
  const update=(id:string,change:Partial<Item>)=>setFiles(old=>old.map(x=>x.id===id?{...x,...change}:x));
  async function send(){
    if(guard.current||!ready)return;
    guard.current=true;setBusy(true);setMessage("");
    try{
      for(const item of files.filter(x=>!x.received&&!x.rejected)){
        const details=item.details??{id:item.id,name:item.file.name,size:item.file.size,context,notes};
        update(item.id,{details,status:"Preparing",progress:0});
        try{
          parseFile(details);
          // A previous attempt may already have uploaded the immutable object.
          const prior=await call(secret,{operation:"finalize",id:item.id}).catch(()=>null);
          if(prior?.rejected){update(item.id,{rejected:true,status:"Rejected — select a valid replacement"});continue;}
          if(prior?.received){update(item.id,{received:true,status:"Received",progress:100});continue;}
          const reservation=await call(secret,{operation:"reserve",file:details});
          if(!reservation.received){
            update(item.id,{status:"Uploading"});
            await put(reservation.storageKey,item.file,{access:"private",token:reservation.token,
              contentType:reservation.mediaType,multipart:item.file.size>8*1024*1024,
              onUploadProgress:p=>update(item.id,{progress:Math.round(p.percentage)})}).catch(()=>null);
            update(item.id,{status:"Confirming receipt"});
            const result=await call(secret,{operation:"finalize",id:item.id});
            if(result.rejected){update(item.id,{rejected:true,status:"Rejected — select a valid replacement"});continue;}
            if(!result.received)throw Error("Not confirmed");
          }
          update(item.id,{received:true,status:"Received",progress:100});
        }catch{update(item.id,{status:"Not confirmed — retry",received:false});}
      }
      setMessage("Files marked Received are recorded. Retry any unconfirmed file before closing this page.");
    }finally{guard.current=false;setBusy(false);}
  }
  return <main className={styles.main}>
    <div className={styles.brand}>FRENCH—WARD</div>
    <h1>Document Drop</h1>
    <p>Send files directly to French-Ward.</p>
    {!ready?<p role="status">{message}</p>:<>
      <label className={styles.picker}>Select files
        <input ref={input} type="file" multiple accept={Object.keys(formats).map(x=>"."+x).join(",")} disabled={busy}
          onChange={e=>{const picked=Array.from(e.target.files??[]);e.target.value="";
            const valid:Item[]=[];let invalid=0;
            for(const file of picked){try{const id=crypto.randomUUID();parseFile({id,name:file.name,size:file.size});valid.push({id,file,status:"Ready",progress:0,received:false});}catch{invalid++;}}
            setFiles(old=>[...old,...valid]);setMessage(invalid?"Some files were unsupported or exceeded 250 MiB.":"");
          }}/>
      </label>
      <small>PDF, photographs, Office documents, ZIPs and videos · Up to 250 MiB per file</small>
      {files.map(x=><div className={styles.file} key={x.id}>
        <strong>{x.file.name}</strong><small>{(x.file.size/1048576).toFixed(1)} MiB · {x.status}</small>
        {(busy || x.received)&&<progress max={100} value={x.progress}/>}
        {x.received&&<small>Receipt: {x.id}</small>}
        {!busy&&!x.received&&!x.details&&<button type="button" onClick={()=>setFiles(old=>old.filter(f=>f.id!==x.id))}>Remove</button>}
      </div>)}
      <label>Company or transaction (optional)<input maxLength={200} value={context} disabled={busy} onChange={e=>setContext(e.target.value)}/></label>
      <label>Additional notes (optional)<textarea maxLength={1000} value={notes} disabled={busy} onChange={e=>setNotes(e.target.value)}/></label>
      <button className={styles.submit} disabled={busy||!files.some(x=>!x.received)} onClick={send}>{busy?"Submitting…":"Submit documents"}</button>
      <p role="status">{message}</p>
      <small>Keep this page open until all files are marked Received. Receipt is not documentary approval.</small>
    </>}
  </main>;
}
