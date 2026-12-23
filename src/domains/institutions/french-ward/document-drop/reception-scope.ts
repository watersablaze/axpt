import type { Prisma } from "@axpt/source-authority-join";
import { institutionReferencePattern, type ReceptionScope } from "./contract";
import { lockOperator, type IntakeActor } from "./intake-context";

export function scopedGrantWhere(scope:ReceptionScope, institutionReference?:string):Prisma.FrenchWardDropGrantWhereInput {
  if(scope==="FRENCH_WARD"){
    if(institutionReference!==undefined)throw Error("Unexpected institutional scope");
    return {receptionScope:"FRENCH_WARD"};
  }
  if(scope!=="AXPT_INSTITUTIONAL" || typeof institutionReference!=="string" || !institutionReferencePattern.test(institutionReference))throw Error("Institutional context required");
  return {receptionScope:"AXPT_INSTITUTIONAL",institutionReference};
}
export function scopedFileWhere(scope:ReceptionScope, institutionReference?:string):Prisma.FrenchWardDropFileWhereInput {
  return {grant:{is:scopedGrantWhere(scope,institutionReference)}};
}
export async function revokeScopedGrant(tx:Prisma.TransactionClient,actor:IntakeActor,id:string,scope:ReceptionScope,institutionReference?:string) {
  await lockOperator(tx,actor);
  return tx.frenchWardDropGrant.updateMany({where:{...scopedGrantWhere(scope,institutionReference),id,originKind:"RECIPIENT_INVITATION",revokedAt:null},data:{revokedAt:new Date(),revokedByUserId:actor.userId}});
}
export async function acknowledgeScopedFile(tx:Prisma.TransactionClient,actor:IntakeActor,id:string,scope:ReceptionScope,institutionReference?:string) {
  await lockOperator(tx,actor);
  return tx.frenchWardDropFile.updateMany({where:{...scopedFileWhere(scope,institutionReference),id,receivedAt:{not:null},reviewedAt:null},data:{reviewedAt:new Date(),reviewedByUserId:actor.userId}});
}
