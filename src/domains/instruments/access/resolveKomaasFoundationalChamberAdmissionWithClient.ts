import type { PrismaClient } from '@prisma/client';
import { resolveKomaasFoundationalParticipation } from './komaasFoundationalParticipation';
/** Basic Chamber viewing only. Delegated powers retain their separate resolver. */
export async function resolveKomaasFoundationalChamberAdmissionWithClient(params:{
  client:Pick<PrismaClient,'domainEvent'>;userId:string;email:string;now?:Date
}) {
  const state=await resolveKomaasFoundationalParticipation(params);
  return {allowed:state.stage==='ACKNOWLEDGED',reason:state.reason,
    orientationRequired:state.stage==='INVITED',invitationId:state.invitationId,agreementSha256:state.agreementSha256};
}
