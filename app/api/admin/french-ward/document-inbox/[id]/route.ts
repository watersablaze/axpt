import { get } from "@vercel/blob";
import { operator, noStore } from "@/domains/institutions/french-ward/document-drop/server";
import { uuid } from "@/domains/institutions/french-ward/document-drop/contract";
import { prisma } from "@/infrastructure/db/prisma";
export const runtime="nodejs";
export const maxDuration=300;
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
  const fail=()=>new Response(null,{status:404,headers:noStore});
  if(!await operator())return fail();
  const {id}=await params;if(!uuid.test(id))return fail();
  try{
    const file=await prisma.frenchWardDropFile.findFirst({where:{id,receivedAt:{not:null}}});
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
