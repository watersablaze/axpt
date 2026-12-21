import { operator, issueInstitutionalGrant, revokeGrant, acknowledgeFile, reconcileFile, noStore } from "@/domains/institutions/french-ward/document-drop/server";
import { institutionReferencePattern, uuid } from "@/domains/institutions/french-ward/document-drop/contract";
import { isSameOriginMutation } from "@/domains/auth/isSameOriginMutation";
export const runtime="nodejs";
export const maxDuration=300;
const scope="AXPT_INSTITUTIONAL" as const;
export async function POST(request:Request){
  const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:noStore});
  if(!isSameOriginMutation(request)||request.headers.has("authorization"))return reply({error:"Access unavailable"},403);
  try{
    const actor=await operator(scope);
    if(!actor)return reply({error:"Access unavailable"},403);
    if(request.headers.get("content-type")?.split(";")[0]!=="application/json")return reply({error:"Invalid request"},415);
    if(Number(request.headers.get("content-length"))>8192)return reply({error:"Invalid request"},413);
    const reader=request.body?.getReader();
    if(!reader)return reply({error:"Invalid request"},400);
    let size=0;const decoder=new TextDecoder();let body="";
    try{
      for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;
        if(size>8192)return reply({error:"Invalid request"},413);body+=decoder.decode(value,{stream:true});}
      body+=decoder.decode();
    }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
    const input=JSON.parse(body);
    if(!input||typeof input!=="object"||Array.isArray(input))return reply({error:"Invalid request"},400);
    if(input.operation==="issue")return reply(await issueInstitutionalGrant(input,actor),201);
    if(Object.keys(input).some(k=>!["operation","id","institutionReference"].includes(k))||
      typeof input.id!=="string"||!uuid.test(input.id)||typeof input.institutionReference!=="string"||
      !institutionReferencePattern.test(input.institutionReference))return reply({error:"Invalid request"},400);
    if(input.operation==="revoke")return reply({changed:(await revokeGrant(actor,input.id,scope,input.institutionReference)).count===1});
    if(input.operation==="acknowledge")return reply({changed:(await acknowledgeFile(actor,input.id,scope,input.institutionReference)).count===1});
    if(input.operation==="reconcile")return reply(await reconcileFile(actor,input.id,scope,input.institutionReference));
    return reply({error:"Invalid request"},400);
  }catch{return reply({error:"Action not confirmed"},409);}
}
