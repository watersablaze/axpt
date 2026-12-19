import { notFound } from "next/navigation";
import { prisma } from "@/infrastructure/db/prisma";
import { operator } from "@/domains/institutions/french-ward/document-drop/server";
import { InboxControls } from "./InboxControls";
import Link from "next/link";
import styles from "../../../french-ward/drop/drop.module.css";
export const dynamic="force-dynamic";
export default async function Page({searchParams}:{searchParams:Promise<{page?:string}>}){
  if(!await operator())notFound();
  const params=await searchParams;
  const index=Math.max(1,Math.min(10000,Number.parseInt(params.page??"1",10)||1));
  const now=new Date();
  const standing={status:"ACTIVE",endedAt:null,recognizedAt:{lte:now}};
  const [users,grants,files,total]=await Promise.all([
    prisma.user.findMany({where:{OR:[{frenchWardInstitutionalParticipant:{is:standing}},{frenchWardGoverningOfficer:{is:standing}}]},
      select:{id:true,email:true,displayName:true,name:true},orderBy:{email:"asc"}}),
    prisma.frenchWardDropGrant.findMany({where:{expiresAt:{gt:now},revokedAt:null},orderBy:{issuedAt:"desc"},select:{id:true,recipientName:true,expiresAt:true}}),
    prisma.frenchWardDropFile.findMany({orderBy:[{reservedAt:"desc"},{id:"desc"}],skip:(index-1)*50,take:50,
      select:{id:true,originalName:true,byteLength:true,context:true,notes:true,reservedAt:true,receivedAt:true,sha256:true,reviewedAt:true,
        tokenExpiresAt:true,rejectedAt:true,verificationAttempts:true,grant:{select:{recipientName:true,revokedAt:true,expiresAt:true}}}}),
    prisma.frenchWardDropFile.count()
  ]);
  return <main className={styles.main} style={{maxWidth:900}}>
    <Link href="/french-ward/home">← French-Ward Home</Link><div className={styles.brand}>FRENCH—WARD</div>
    <h1>Document Inbox</h1>
    <p>Private intake. Files are not verified for safety, authenticity or institutional admission. Scan downloads before opening; never extract untrusted archives automatically.</p>
    <InboxControls users={users.map(u=>({id:u.id,label:(u.displayName||u.name||u.email)+" · "+u.email}))}
      grants={grants.map(g=>({...g,expiresAt:g.expiresAt.toISOString()}))}/>
    <h2>Submissions ({total})</h2>
    {files.map(f=><section className={styles.file} key={f.id}>
      <strong>{f.originalName}</strong><small>Link issued to {f.grant.recipientName} · {f.reservedAt.toISOString()} · {(f.byteLength/1048576).toFixed(1)} MiB</small>
      <small>{f.receivedAt?(f.reviewedAt?"Acknowledged":"Received · awaiting review"):f.rejectedAt?"Rejected — not received":f.verificationAttempts>=3?"Verification limit reached — not received":"Pending or interrupted — not received"}</small>
      {f.context&&<p>{f.context}</p>}{f.notes&&<p style={{whiteSpace:"pre-wrap"}}>{f.notes}</p>}
      {f.receivedAt?<><small>SHA-256: {f.sha256}</small><a href={"/api/admin/french-ward/document-inbox/"+f.id}>Download quarantined original</a>
        {!f.reviewedAt&&<InboxControls acknowledgeId={f.id}/>}</>:<><small>Reservation {f.id} · Last upload token expires {f.tokenExpiresAt.toISOString()}</small>{!f.rejectedAt&&f.verificationAttempts<3&&!f.grant.revokedAt&&f.grant.expiresAt>now&&<InboxControls reconcileId={f.id}/>}</>}
    </section>)}
    <nav>{index>1&&<Link href={"?page="+(index-1)}>Previous</Link>}{" · "}{index*50<total&&<Link href={"?page="+(index+1)}>Next</Link>}</nav>
  </main>;
}
