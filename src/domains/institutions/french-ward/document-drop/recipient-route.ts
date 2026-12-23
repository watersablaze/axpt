import { isSameOriginMutation } from "@/domains/auth/isSameOriginMutation";
import { checkGrant, checkInstitutionalGrant, reserve, finalize, noStore } from "@/domains/institutions/french-ward/document-drop/server";
import { receptionEnabled, uuid, type ReceptionScope } from "@/domains/institutions/french-ward/document-drop/contract";

export async function recipientDropPost(request:Request,scope:ReceptionScope) {
  const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:noStore});
  if ((scope==="AXPT_INSTITUTIONAL"&&process.env.NODE_ENV==="production"&&new URL(request.url).protocol!=="https:") || !receptionEnabled(scope) || !isSameOriginMutation(request)) return reply({error:"Access unavailable"},403);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return reply({error:"Invalid request"},415);
  const length=Number(request.headers.get("content-length"));
  if (length>8192) return reply({error:"Invalid request"},413);
  try {
    const reader=request.body?.getReader();
    if(!reader) return reply({error:"Invalid request"},400);
    let size=0; const decoder=new TextDecoder(); let raw="";
    try {
      for (;;) {const {done,value}=await reader.read(); if(done)break; size+=value.byteLength;
        if(size>8192) return reply({error:"Invalid request"},413); raw+=decoder.decode(value,{stream:true});}
      raw+=decoder.decode();
    } finally {await reader.cancel().catch(()=>{});reader.releaseLock();}
    const input=JSON.parse(raw);
    const auth=request.headers.get("authorization");
    if(scope==="AXPT_INSTITUTIONAL"){
      const keys=input?.operation==="check"?["operation"]:input?.operation==="reserve"?["operation","file"]:input?.operation==="finalize"?["operation","id"]:[];
      if(!input || typeof input!=="object" || Array.isArray(input) || !keys.length || Object.keys(input).some(k=>!keys.includes(k)))return reply({error:"Invalid request"},400);
      if(input.operation==="reserve"&&(!input.file||typeof input.file!=="object"||Array.isArray(input.file)||Object.keys(input.file).some(k=>!["id","name","size","context","notes"].includes(k))))return reply({error:"Invalid request"},400);
    }
    if (input?.operation==="check") return reply(scope==="AXPT_INSTITUTIONAL"?await checkInstitutionalGrant(auth):{available:await checkGrant(auth)});
    if (input?.operation==="reserve") return reply(await reserve(auth,input.file,scope));
    if (input?.operation==="finalize" && typeof input.id==="string" && uuid.test(input.id)) return reply(await finalize(auth,input.id,scope));
    return reply({error:"Invalid request"},400);
  } catch {return reply({error:"Submission not confirmed. Reopen your private link or retry the file."},409);}
}
