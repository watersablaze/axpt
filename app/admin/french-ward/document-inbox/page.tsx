import { notFound } from "next/navigation";
import { getDocumentDropPrisma } from "@/infrastructure/db/documentDropPrisma";
import { operator } from "@/domains/institutions/french-ward/document-drop/server";
import { ReceptionDiagnostics } from "./ReceptionDiagnostics";
import { InboxControls } from "./InboxControls";
import { administrativeIntakeEnabled, institutionalDropEnabled } from "@/domains/institutions/french-ward/document-drop/contract";
import DropClient from "../../../french-ward/drop/DropClient";
import Link from "next/link";
import styles from "./inbox.module.css";
export const dynamic="force-dynamic";
export default async function Page({searchParams}:{searchParams:Promise<{page?:string;view?:string}>}){
  const actor=await operator();
  if(!actor)notFound();
  const adminIntake=administrativeIntakeEnabled();
  const params=await searchParams;
  const index=Math.max(1,Math.min(10000,Number.parseInt(params.page??"1",10)||1));
  const now=new Date();
  const view=params.view==="invitations"||params.view==="security"||(adminIntake&&params.view==="intake")?params.view:"inbox";
  const ownContext=view==="intake"&&adminIntake?await getDocumentDropPrisma().frenchWardDropGrant.findFirst({
    where:{receptionScope:"FRENCH_WARD",originKind:"ADMINISTRATIVE_INTAKE",issuedByUserId:actor.userId,revokedAt:null,expiresAt:{gt:now}},
    select:{id:true,expiresAt:true},orderBy:{issuedAt:"desc"}
  }):null;
  const date=(d:Date)=>d.toLocaleString("en-GB",{dateStyle:"medium",timeStyle:"short",timeZone:"UTC"})+" UTC";
  const standing={status:"ACTIVE",endedAt:null,recognizedAt:{lte:now}};
  const [users,grants,files,total,received,awaiting,grantTotal]=await Promise.all([
    view==="invitations"?getDocumentDropPrisma().user.findMany({where:{OR:[{frenchWardInstitutionalParticipant:{is:standing}},{frenchWardGoverningOfficer:{is:standing}}]},
      select:{id:true,email:true,displayName:true,name:true},orderBy:{email:"asc"}}):Promise.resolve([]),
    view==="invitations"?getDocumentDropPrisma().frenchWardDropGrant.findMany({
      where:{receptionScope:"FRENCH_WARD",originKind:"RECIPIENT_INVITATION"},
      orderBy:[{issuedAt:"desc"},{id:"desc"}],
      skip:(index-1)*50,take:50,
      select:{id:true,recipientName:true,expiresAt:true,revokedAt:true}
    }):Promise.resolve([]),
    view==="inbox"?getDocumentDropPrisma().frenchWardDropFile.findMany({where:{grant:{is:{receptionScope:"FRENCH_WARD"}}},orderBy:[{reservedAt:"desc"},{id:"desc"}],skip:(index-1)*50,take:50,
      select:{id:true,originalName:true,byteLength:true,context:true,notes:true,reservedAt:true,receivedAt:true,sha256:true,reviewedAt:true,
        tokenExpiresAt:true,rejectedAt:true,verificationAttempts:true,grant:{select:{originKind:true,recipientName:true,issuedByUserId:true,issuer:{select:{displayName:true,name:true}},revokedAt:true,expiresAt:true}}}}):Promise.resolve([]),
    view==="inbox"?getDocumentDropPrisma().frenchWardDropFile.count({where:{grant:{is:{receptionScope:"FRENCH_WARD"}}}}):Promise.resolve(0),
    view!=="invitations"?getDocumentDropPrisma().frenchWardDropFile.count({where:{grant:{is:{receptionScope:"FRENCH_WARD"}},receivedAt:{not:null}}}):Promise.resolve(0),
    view==="inbox"?getDocumentDropPrisma().frenchWardDropFile.count({where:{grant:{is:{receptionScope:"FRENCH_WARD"}},receivedAt:{not:null},reviewedAt:null}}):Promise.resolve(0),
    view==="invitations"?getDocumentDropPrisma().frenchWardDropGrant.count({where:{receptionScope:"FRENCH_WARD",originKind:"RECIPIENT_INVITATION"}}):Promise.resolve(0)
  ]);
  return <main className={styles.main}>
    <Link href="/french-ward/home">← French-Ward Home</Link><div className={styles.brand}>FRENCH—WARD</div>
    <h1>Document Inbox</h1>
    <ReceptionDiagnostics actor={actor} scope="FRENCH_WARD"/>
    {institutionalDropEnabled()&&<Link href="/admin/document-inbox">AXPT institutional reception</Link>}
    <nav className={styles.tabs} aria-label="Document views">{(adminIntake?["inbox","invitations","security","intake"]:["inbox","invitations","security"]).map(v=><Link key={v} href={"?view="+v} aria-current={view===v?"page":undefined}>{v==="intake"?"Add documents":v[0].toUpperCase()+v.slice(1)}</Link>)}</nav>
    <p>Private intake. Files are not verified for safety, authenticity or institutional admission. Scan downloads before opening; never extract untrusted archives automatically.</p>
    {view==="invitations"&&<><InboxControls users={users.map(u=>({id:u.id,label:(u.displayName||u.name||u.email)+" · "+u.email}))}
      grants={grants.map(g=>({id:g.id,recipientName:g.recipientName??"Recipient unavailable",expiresAt:date(g.expiresAt),state:g.revokedAt?"Revoked":g.expiresAt<=now?"Expired":"Active"}))}/>
      <p>Invitations ({grantTotal}) · Page {index}</p>
      <nav aria-label="Invitation pages">
        {index>1&&<Link href={"?view=invitations&page="+(index-1)}>Previous</Link>}
        {index*50<grantTotal&&<Link href={"?view=invitations&page="+(index+1)}>Next</Link>}
      </nav>
    </>}
    {view==="intake"&&adminIntake&&<section className={styles.file}>
      <p>Submitting administrator: {actor.displayName??actor.userId}</p>
      <small>One 24-hour intake window · Up to 100 files and 2 GiB in total. Cancellation closes the window until expiry.</small>
      {ownContext&&<small>Current intake expires {date(ownContext.expiresAt)}</small>}
      <DropClient administrative administrativeContextId={ownContext?.id}/>
    </section>}
    {view==="security"&&<section className={styles.file}><h2>Document security</h2><p>Automated malware inspection is not enabled.</p><p>{received} received documents · No automated scan results</p></section>}
    {view==="inbox"&&<>
    <div className={styles.metrics}><div>{received}<small>Received</small></div><div>{awaiting}<small>Awaiting review</small></div><div>{received-awaiting}<small>Acknowledged</small></div></div>
    <h2>Submissions ({total})</h2>{files.length===0&&<p>No submissions on this page.</p>}
    {files.map(f=><section className={styles.file} key={f.id}>
      <strong><span className={styles.fileType}>{f.originalName.split(".").pop()?.toUpperCase()}</span> {f.originalName}</strong><small>{f.grant.originKind==="ADMINISTRATIVE_INTAKE"?"Administrative intake by "+(f.grant.issuer.displayName??f.grant.issuer.name??f.grant.issuedByUserId):"Link issued to "+f.grant.recipientName} · {date(f.reservedAt)} · {(f.byteLength/1048576).toFixed(1)} MiB</small>
      <small>{f.receivedAt?(f.reviewedAt?"Acknowledged":"Received · awaiting review"):f.rejectedAt?"Rejected — not received":f.verificationAttempts>=3?"Verification limit reached — not received":"Pending or interrupted — not received"}</small>
      <details><summary>Document details</summary>{f.context&&<p>{f.context}</p>}{f.notes&&<p style={{whiteSpace:"pre-wrap"}}>{f.notes}</p>}{f.receivedAt&&<small>SHA-256: {f.sha256}</small>}</details>
      {f.receivedAt?<>{f.grant.originKind==="RECIPIENT_INVITATION"?<a href={"/api/admin/french-ward/document-inbox/"+f.id}>Download quarantined original</a>:<small>Administrative receipt — retrieval subject to coordinated security clearance.</small>}
        {!f.reviewedAt&&<InboxControls acknowledgeId={f.id}/>}</>:<><small>Reservation {f.id} · Last upload token expires {date(f.tokenExpiresAt)}</small>{!f.rejectedAt&&f.verificationAttempts<3&&(f.grant.originKind==="RECIPIENT_INVITATION"||(adminIntake&&!f.grant.revokedAt&&f.grant.expiresAt>now&&f.grant.issuedByUserId===actor.userId))&&<InboxControls reconcileId={f.id}/>}</>}
    </section>)}
    <nav>{index>1&&<Link href={"?page="+(index-1)}>Previous</Link>}{index*50<total&&<Link href={"?page="+(index+1)}>Next</Link>}</nav></>}
  </main>;
}
