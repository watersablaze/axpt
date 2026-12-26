import { get } from "@vercel/blob";
import { operator, noStore } from "@/domains/institutions/french-ward/document-drop/server";
import { uuid } from "@/domains/institutions/french-ward/document-drop/contract";
import { getDocumentDropPrisma } from "@/infrastructure/db/documentDropPrisma";
import { lockOperator } from "@/domains/institutions/french-ward/document-drop/intake-context";
import { resolveFrenchWardReceipt } from "@/domains/security/document-inspection/registration";
import { assertSameReceipt } from "@/domains/security/document-inspection/contract";
import { inspectionAllowsRetrieval } from "@/domains/security/document-inspection/retrieval";
import { verifiedAttachment } from "@/domains/security/document-inspection/verified-attachment";
export const runtime="nodejs";
export const maxDuration=300;
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){
  const fail=()=>new Response(null,{status:404,headers:noStore});
  try{
    const actor=await operator();if(!actor)return fail();
    const {id}=await params;if(!uuid.test(id))return fail();
    const selected=await getDocumentDropPrisma().$transaction(async tx=>{
      await lockOperator(tx,actor);
      const scopedFile=await tx.frenchWardDropFile.findFirst({where:{id,receivedAt:{not:null},grant:{is:{receptionScope:"FRENCH_WARD"}}}});
      if(!scopedFile)return null;
      const receipt=await resolveFrenchWardReceipt(tx,id);
      if(!await inspectionAllowsRetrieval(tx,receipt))return null;
      return {receipt,originalName:scopedFile.originalName};
    });
    if(!selected)return fail();
    const {receipt,originalName}=selected;
    const encoded=encodeURIComponent(originalName).replace(/['()*]/g,c=>"%"+c.charCodeAt(0).toString(16).toUpperCase());
    const stream=await verifiedAttachment(receipt,get,async()=>{
      const current=await operator();
      if(!current||current.userId!==actor.userId||current.sessionId!==actor.sessionId)return false;
      return getDocumentDropPrisma().$transaction(async tx=>{
        await lockOperator(tx,current);
        const scopedFile=await tx.frenchWardDropFile.findFirst({
          where:{id,receivedAt:{not:null},grant:{is:{receptionScope:"FRENCH_WARD"}}}
        });
        if(!scopedFile)return false;
        const latest=await resolveFrenchWardReceipt(tx,id);
        assertSameReceipt(receipt,latest);
        return inspectionAllowsRetrieval(tx,latest);
      });
    },request.signal);
    try{
      return new Response(stream,{headers:{...noStore,"Content-Type":"application/octet-stream",
        "Content-Disposition":"attachment; filename*=UTF-8''"+encoded,"Content-Length":String(receipt.byteLength),
        "Content-Security-Policy":"default-src 'none'; sandbox","X-Frame-Options":"DENY"}});
    }catch(error){await stream.cancel().catch(()=>{});throw error;}
  }catch{return fail();}
}
