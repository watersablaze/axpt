import { operator, openAdminIntake, reserveAdminIntake, finalizeAdminIntake, cancelAdminIntake, noStore } from "@/domains/institutions/french-ward/document-drop/server";
import { administrativeIntakeEnabled } from "@/domains/institutions/french-ward/document-drop/contract";
import { parseAdministrativeRequest } from "@/domains/institutions/french-ward/document-drop/admin-request";
import { isSameOriginMutation } from "@/domains/auth/isSameOriginMutation";

export const runtime="nodejs";
export const maxDuration=300;
export async function POST(request:Request) {
  const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:noStore});
  // No invitation credentials or client-asserted originating principal.
  if(!administrativeIntakeEnabled() || !isSameOriginMutation(request) || request.headers.has("authorization"))
    return reply({error:"Access unavailable"},403);
  const actor=await operator();
  if(!actor)return reply({error:"Access unavailable"},403);
  if(request.headers.get("content-type")?.split(";")[0]!=="application/json")return reply({error:"Invalid request"},415);
  if(Number(request.headers.get("content-length"))>8192)return reply({error:"Invalid request"},413);
  let input;
  try {
    const reader=request.body?.getReader();
    if(!reader)return reply({error:"Invalid request"},400);
    const decoder=new TextDecoder();let size=0,raw="";
    try {
      for(;;){
        const {done,value}=await reader.read();
        if(done)break;
        size+=value.byteLength;
        if(size>8192)return reply({error:"Invalid request"},413);
        raw+=decoder.decode(value,{stream:true});
      }
      raw+=decoder.decode();
    } finally {await reader.cancel().catch(()=>{});reader.releaseLock();}
    input=parseAdministrativeRequest(JSON.parse(raw));
  }catch{return reply({error:"Invalid request"},400);}
  try {
    switch(input.operation){
      case "open":return reply(await openAdminIntake(actor));
      case "reserve":return reply(await reserveAdminIntake(actor,input.contextId,input.file));
      case "finalize":return reply(await finalizeAdminIntake(actor,input.contextId,input.id));
      case "cancel":return reply(await cancelAdminIntake(actor,input.contextId));
    }
  }catch{return reply({error:"Action not confirmed"},409);}
}
