import { operator, issueGrant, revokeGrant, acknowledgeFile, reconcileFile, noStore } from "@/domains/institutions/french-ward/document-drop/server";
import { uuid } from "@/domains/institutions/french-ward/document-drop/contract";
import { isSameOriginMutation } from "@/domains/auth/isSameOriginMutation";
export const runtime="nodejs";
export const maxDuration=300;
export async function POST(request:Request){
  const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:noStore});
  const actor=await operator();
  if(!actor||!isSameOriginMutation(request))return reply({error:"Access unavailable"},403);
  try{
    if(request.headers.get("content-type")?.split(";")[0]!=="application/json")return reply({error:"Invalid request"},415);
    const input=await request.json();
    if(input?.operation==="issue"&&typeof input.userId==="string"&&input.userId.length<100)return reply(await issueGrant(input.userId,actor),201);
    if(input?.operation==="revoke"&&typeof input.id==="string"&&uuid.test(input.id)){
      const result=await revokeGrant(actor,input.id);
      return reply({changed:result.count===1});
    }
    if(input?.operation==="acknowledge"&&typeof input.id==="string"&&uuid.test(input.id)){
      const result=await acknowledgeFile(actor,input.id);
      return reply({changed:result.count===1});
    }
    if(input?.operation==="reconcile"&&typeof input.id==="string"&&uuid.test(input.id)){await reconcileFile(actor,input.id);return reply({changed:true});}
    return reply({error:"Invalid request"},400);
  }catch{return reply({error:"Action not confirmed"},409);}
}
