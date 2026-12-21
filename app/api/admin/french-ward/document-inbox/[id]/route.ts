import { get } from "@vercel/blob";
import { operator, noStore } from "@/domains/institutions/french-ward/document-drop/server";
import { uuid } from "@/domains/institutions/french-ward/document-drop/contract";
import { atelierPrisma as prisma } from "@/domains/instruments/atelier/db";
import { lockOperator } from "@/domains/institutions/french-ward/document-drop/intake-context";
import { resolveFrenchWardReceipt } from "@/domains/security/document-inspection/registration";
import { inspectionAllowsRetrieval } from "@/domains/security/document-inspection/retrieval";
export const runtime="nodejs";
export const maxDuration=300;
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
  const fail=()=>new Response(null,{status:404,headers:noStore});
  const actor=await operator();if(!actor)return fail();
  const {id}=await params;if(!uuid.test(id))return fail();
  try{
    const file=await prisma.$transaction(async tx=>{
      await lockOperator(tx,actor);
      const scopedFile=await tx.frenchWardDropFile.findFirst({where:{id,receivedAt:{not:null},grant:{is:{receptionScope:"FRENCH_WARD"}}}});
      if(!scopedFile)return null;
      const receipt=await resolveFrenchWardReceipt(tx,id);
      if(!await inspectionAllowsRetrieval(tx,receipt))return null;
      return scopedFile;
    });
    if(!file)return fail();
    const blob=await get(file.storageKey,{access:"private",useCache:false});
    if(!blob||blob.statusCode!==200)return fail();
    if(blob.blob.size!==file.byteLength||blob.blob.contentType!==file.mediaType||blob.blob.etag!==file.etag){
      await blob.stream.cancel();return fail();
    }
    const encoded=encodeURIComponent(file.originalName).replace(/['()*]/g,c=>"%"+c.charCodeAt(0).toString(16).toUpperCase());
    return new Response(blob.stream,{headers:{...noStore,"Content-Type":"application/octet-stream",
      "Content-Disposition":"attachment; filename*=UTF-8''"+encoded,"Content-Length":String(file.byteLength),
      "Content-Security-Policy":"default-src 'none'; sandbox","X-Frame-Options":"DENY"}});
  }catch{return fail();}
}
