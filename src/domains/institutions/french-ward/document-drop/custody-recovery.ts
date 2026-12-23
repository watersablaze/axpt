import type { Prisma } from "@axpt/source-authority-join";
import { uuid,type ReceptionScope } from "./contract";
import { lockOperator,type IntakeActor } from "./intake-context";
import { scopedFileWhere } from "./reception-scope";

// Existing recipient reservation only. Deliberately does not resolve active
// invitation standing or create a grant, reservation or storage credential.
export async function fileForRecipientRecovery(tx:Prisma.TransactionClient,actor:IntakeActor,id:string,scope:ReceptionScope,reference?:string) {
  if(!uuid.test(id))throw Error("File unavailable");
  await lockOperator(tx,actor);
  const where=scopedFileWhere(scope,reference);
  const candidate=await tx.frenchWardDropFile.findFirst({where:{...where,id},select:{grantId:true}});
  if(!candidate)throw Error("File unavailable");
  const rows=await tx.$queryRaw<{id:string}[]>`
    SELECT id FROM "FrenchWardDropGrant" WHERE id=${candidate.grantId}
      AND "originKind"='RECIPIENT_INVITATION' AND "receptionScope"::text=${scope} FOR UPDATE`;
  if(!rows.length)throw Error("File unavailable");
  const file=await tx.frenchWardDropFile.findFirstOrThrow({where:{...where,id,grantId:candidate.grantId}});
  if(file.storageKey!=="french-ward/drop/v1/"+candidate.grantId+"/"+id)throw Error("Storage identity mismatch");
  return file;
}
