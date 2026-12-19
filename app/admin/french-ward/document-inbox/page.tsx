import { notFound } from "next/navigation";
import { prisma } from "@/infrastructure/db/prisma";
import { operator } from "@/domains/institutions/french-ward/document-drop/server";
import { InboxControls } from "./InboxControls";
import Link from "next/link";
import styles from "./inbox.module.css";
export const dynamic="force-dynamic";
export default async function Page({searchParams}:{searchParams:Promise<{page?:string;view?:string}>}){
  if(!await operator())notFound();
  const params=await searchParams;
  const index=Math.max(1,Math.min(10000,Number.parseInt(params.page??"1",10)||1));
  const now=new Date();
  const view=params.view==="invitations"||params.view==="security"?params.view:"inbox";
  const date=(d:Date)=>d.toLocaleString("en-GB",{dateStyle:"medium",timeStyle:"short",timeZone:"UTC"})+" UTC";
  const standing={status:"ACTIVE",endedAt:null,recognizedAt:{lte:now}};
  const [users,grants,files,total,received,awaiting,grantTotal]=await Promise.all([
    view==="invitations"?prisma.user.findMany({where:{OR:[{frenchWardInstitutionalParticipant:{is:standing}},{frenchWardGoverningOfficer:{is:standing}}]},
      select:{id:true,email:true,displayName:true,name:true},orderBy:{email:"asc"}}):Promise.resolve([]),
    view==="invitations"?prisma.frenchWardDropGrant.findMany({
      orderBy:[{issuedAt:"desc"},{id:"desc"}],
      skip:(index-1)*50,take:50,
      select:{id:true,recipientName:true,expiresAt:true,revokedAt:true}
    }):Promise.resolve([]),
    view==="inbox"?prisma.frenchWardDropFile.findMany({orderBy:[{reservedAt:"desc"},{id:"desc"}],skip:(index-1)*50,take:50,
      select:{id:true,originalName:true,byteLength:true,context:true,notes:true,reservedAt:true,receivedAt:true,sha256:true,reviewedAt:true,
        tokenExpiresAt:true,rejectedAt:true,verificationAttempts:true,grant:{select:{recipientName:true,revokedAt:true,expiresAt:true}}}}):Promise.resolve([]),
    view==="inbox"?prisma.frenchWardDropFile.count():Promise.resolve(0),
    view!=="invitations"?prisma.frenchWardDropFile.count({where:{receivedAt:{not:null}}}):Promise.resolve(0),
    view==="inbox"?prisma.frenchWardDropFile.count({where:{receivedAt:{not:null},reviewedAt:null}}):Promise.resolve(0),
    view==="invitations"?prisma.frenchWardDropGrant.count():Promise.resolve(0)
  ]);
  return <main className={styles.main}>
    <Link href="/french-ward/home">← French-Ward Home</Link><div className={styles.brand}>FRENCH—WARD</div>
    <h1>Document Inbox</h1>
    <nav className={styles.tabs} aria-label="Document views">{["inbox","invitations","security"].map(v=><Link key={v} href={"?view="+v} aria-current={view===v?"page":undefined}>{v[0].toUpperCase()+v.slice(1)}</Link>)}</nav>
    <p>Private intake. Files are not verified for safety, authenticity or institutional admission. Scan downloads before opening; never extract untrusted archives automatically.</p>
    {view==="invitations"&&<><InboxControls users={users.map(u=>({id:u.id,label:(u.displayName||u.name||u.email)+" · "+u.email}))}
      grants={grants.map(g=>({id:g.id,recipientName:g.recipientName,expiresAt:date(g.expiresAt),state:g.revokedAt?"Revoked":g.expiresAt<=now?"Expired":"Active"}))}/>
      <p>Invitations ({grantTotal}) · Page {index}</p>
      <nav aria-label="Invitation pages">
        {index>1&&<Link href={"?view=invitations&page="+(index-1)}>Previous</Link>}
        {index*50<grantTotal&&<Link href={"?view=invitations&page="+(index+1)}>Next</Link>}
      </nav>
    </>}
    {view==="security"&&<section className={styles.file}><h2>Document security</h2><p>Automated malware inspection is not enabled.</p><p>{received} received documents · No automated scan results</p></section>}
    {view==="inbox"&&<>
    <div className={styles.metrics}><div>{received}<small>Received</small></div><div>{awaiting}<small>Awaiting review</small></div><div>{received-awaiting}<small>Acknowledged</small></div></div>
    <h2>Submissions ({total})</h2>{files.length===0&&<p>No submissions on this page.</p>}
    {files.map(f=><section className={styles.file} key={f.id}>
      <strong><span className={styles.fileType}>{f.originalName.split(".").pop()?.toUpperCase()}</span> {f.originalName}</strong><small>Link issued to {f.grant.recipientName} · {date(f.reservedAt)} · {(f.byteLength/1048576).toFixed(1)} MiB</small>
      <small>{f.receivedAt?(f.reviewedAt?"Acknowledged":"Received · awaiting review"):f.rejectedAt?"Rejected — not received":f.verificationAttempts>=3?"Verification limit reached — not received":"Pending or interrupted — not received"}</small>
      <details><summary>Document details</summary>{f.context&&<p>{f.context}</p>}{f.notes&&<p style={{whiteSpace:"pre-wrap"}}>{f.notes}</p>}{f.receivedAt&&<small>SHA-256: {f.sha256}</small>}</details>
      {f.receivedAt?<><a href={"/api/admin/french-ward/document-inbox/"+f.id}>Download quarantined original</a>
        {!f.reviewedAt&&<InboxControls acknowledgeId={f.id}/>}</>:<><small>Reservation {f.id} · Last upload token expires {date(f.tokenExpiresAt)}</small>{!f.rejectedAt&&f.verificationAttempts<3&&!f.grant.revokedAt&&f.grant.expiresAt>now&&<InboxControls reconcileId={f.id}/>}</>}
    </section>)}
    <nav>{index>1&&<Link href={"?page="+(index-1)}>Previous</Link>}{index*50<total&&<Link href={"?page="+(index+1)}>Next</Link>}</nav></>}
  </main>;
}
