import { handleClaim } from '../../../../../src/domains/security/document-inspection/control-plane';
import { claimInspection } from '../../../../../src/domains/security/document-inspection/jobs';
import { authorizeInspectionRead,mintInspectionRead } from '../../../../../src/domains/security/document-inspection/signed-read';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;

export async function POST(request:Request){
  return handleClaim(request,async workerId=>{
    const {getDocumentDropPrisma}=await import(
      '../../../../../src/infrastructure/db/documentDropPrisma'
    );

    const claim=await getDocumentDropPrisma().$transaction(
      tx=>claimInspection(tx,workerId)
    );

    if(!claim)return null;

    const authorized=await getDocumentDropPrisma().$transaction(
      tx=>authorizeInspectionRead(tx,claim)
    );

    const signed=await mintInspectionRead(authorized);

    return {
      ...claim,
      ...signed
    };
  });
}
