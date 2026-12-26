import { notFound } from "next/navigation";
import Link from "next/link";
import { getDocumentDropPrisma } from "@/infrastructure/db/documentDropPrisma";
import { operator } from "@/domains/institutions/french-ward/document-drop/server";
import { institutionReferencePattern } from "@/domains/institutions/french-ward/document-drop/contract";
import { lockOperator } from "@/domains/institutions/french-ward/document-drop/intake-context";
import { scopedGrantWhere, scopedFileWhere } from "@/domains/institutions/french-ward/document-drop/reception-scope";
import { ReceptionDiagnostics } from "../french-ward/document-inbox/ReceptionDiagnostics";
import { InboxControls } from "../french-ward/document-inbox/InboxControls";
import styles from "../french-ward/document-inbox/inbox.module.css";
export const dynamic="force-dynamic";
const scope="AXPT_INSTITUTIONAL" as const;
const date=(value:Date)=>value.toLocaleString("en-GB",{dateStyle:"medium",timeStyle:"short",timeZone:"UTC"})+" UTC";

export default async function Page({searchParams}:{searchParams:Promise<{institution?:string;page?:string;view?:string}>}){
  const actor=await operator(scope);
  if(!actor)notFound();
  const params=await searchParams;
  const reference=params.institution;
  if(reference!==undefined&&(typeof reference!=="string"||!institutionReferencePattern.test(reference)))notFound();
  const index=Math.max(1,Math.min(10000,Number.parseInt(params.page??"1",10)||1));
  const invitations=params.view==="invitations";
  const data=await getDocumentDropPrisma().$transaction(async tx=>{
    await lockOperator(tx,actor);
    const contexts=await tx.frenchWardDropGrant.findMany({
      where:{receptionScope:scope},distinct:["institutionReference"],orderBy:{institutionReference:"asc"},take:100,
      select:{institutionReference:true,institutionName:true}
    });
    const context=reference?await tx.frenchWardDropGrant.findFirst({where:scopedGrantWhere(scope,reference),select:{institutionReference:true,institutionName:true}}):null;
    const grants=context&&invitations?await tx.frenchWardDropGrant.findMany({where:scopedGrantWhere(scope,reference),orderBy:[{issuedAt:"desc"},{id:"desc"}],skip:(index-1)*50,take:50,select:{id:true,recipientName:true,representativeCapacity:true,recognitionBasis:true,invitedEmail:true,expiresAt:true,revokedAt:true}}):[];
    const files=context&&!invitations?await tx.frenchWardDropFile.findMany({where:scopedFileWhere(scope,reference),orderBy:[{reservedAt:"desc"},{id:"desc"}],skip:(index-1)*50,take:50,
      select:{id:true,originalName:true,byteLength:true,notes:true,context:true,reservedAt:true,receivedAt:true,sha256:true,reviewedAt:true,rejectedAt:true,verificationAttempts:true,grant:{select:{recipientName:true,representativeCapacity:true,invitedEmail:true,revokedAt:true,expiresAt:true}}}}):[];
    const total=context?(invitations?await tx.frenchWardDropGrant.count({where:scopedGrantWhere(scope,reference)}):await tx.frenchWardDropFile.count({where:scopedFileWhere(scope,reference)})):0;
    return {contexts,context,grants,files,total};
  }).catch(()=>null);
  if(!data||(reference&&!data.context))notFound();
  const now=new Date();
  const href=(view:string,page=1)=>"?institution="+encodeURIComponent(reference??"")+"&view="+view+"&page="+page;
  return <main className={styles.main}>
    <div className={styles.brand}>AXPT</div>
    <h1>Institutional document reception</h1>
    <Link href="/admin/french-ward/document-inbox">French-Ward Document Inbox</Link>
    <p>Private intake. Receipt, inspection clearance and institutional admission remain separate.</p>
    <ReceptionDiagnostics actor={actor} scope={scope}/>
    <nav className={styles.tabs} aria-label="Institutional contexts"><Link href="/admin/document-inbox">New reception invitation</Link>
      {data.contexts.map(c=>c.institutionReference&&<Link key={c.institutionReference} href={"?institution="+encodeURIComponent(c.institutionReference)} aria-current={reference===c.institutionReference?"page":undefined}>{c.institutionName} · {c.institutionReference}</Link>)}
    </nav>
    {!data.context?<InboxControls institutional/>:<>
      <h2>{data.context.institutionName} · {reference}</h2>
      <nav className={styles.tabs} aria-label="Reception views"><Link href={href("inbox")} aria-current={!invitations?"page":undefined}>Submissions</Link><Link href={href("invitations")} aria-current={invitations?"page":undefined}>Invitations</Link></nav>
      {invitations?<InboxControls key={reference} institutional institutionReference={reference} institutionName={data.context.institutionName??undefined}
        grants={data.grants.map(g=>({id:g.id,recipientName:(g.recipientName??"Recipient unavailable")+" · "+g.representativeCapacity+" · "+g.invitedEmail+" · "+g.recognitionBasis,expiresAt:date(g.expiresAt),state:g.revokedAt?"Revoked":g.expiresAt<=now?"Expired":"Active"}))}/>:
        <>{data.files.length===0&&<p>No submissions on this page.</p>}{data.files.map(f=><section className={styles.file} key={f.id}>
          <strong>{f.originalName}</strong>
          <small>Invitation assigned to {f.grant.recipientName} · {f.grant.representativeCapacity} · {f.grant.invitedEmail} · Invitation possession (not independent authentication) · {date(f.reservedAt)} · {(f.byteLength/1048576).toFixed(1)} MiB</small>
          <small>{f.receivedAt?(f.reviewedAt?"Acknowledged":"Received · awaiting review"):f.rejectedAt?"Rejected — not received":f.verificationAttempts>=3?"Verification limit reached — not received":"Pending or interrupted — not received"}</small>
          <details><summary>Document details</summary>{f.context&&<p>{f.context}</p>}{f.notes&&<p style={{whiteSpace:"pre-wrap"}}>{f.notes}</p>}{f.receivedAt&&<small>Receipt {f.id} · SHA-256: {f.sha256}</small>}</details>
          {f.receivedAt?<><small>Private receipt; retrieval is not commissioned for this entrance.</small>{!f.reviewedAt&&<InboxControls institutional institutionReference={reference} acknowledgeId={f.id}/>}</>:
            !f.rejectedAt&&f.verificationAttempts<3&&<InboxControls institutional institutionReference={reference} reconcileId={f.id}/>}
        </section>)}</>}
      <p>{data.total} {invitations?"invitations":"submissions"} · Page {index}</p>
      <nav>{index>1&&<Link href={href(invitations?"invitations":"inbox",index-1)}>Previous</Link>}{index*50<data.total&&<Link href={href(invitations?"invitations":"inbox",index+1)}>Next</Link>}</nav>
    </>}
  </main>;
}
