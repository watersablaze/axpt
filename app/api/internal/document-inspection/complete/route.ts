import { handleCompletion } from '../../../../../src/domains/security/document-inspection/control-plane';
import { completeInspection } from '../../../../../src/domains/security/document-inspection/jobs';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;

export async function POST(request:Request){
  return handleCompletion(request,async(workerId,input)=>{
    const {getDocumentDropPrisma}=await import(
      '../../../../../src/infrastructure/db/documentDropPrisma'
    );

    return getDocumentDropPrisma().$transaction(tx=>
      completeInspection(tx,{
        inspectionId:input.inspectionId,
        attempt:input.attempt,
        leaseId:input.leaseId,
        workerId
      },input.outcome)
    );
  });
}
