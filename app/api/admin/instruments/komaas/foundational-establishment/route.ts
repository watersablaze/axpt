import { isSameOriginMutation } from '@/domains/auth/isSameOriginMutation';
import { establishKomaasFoundation, type EstablishmentInput } from '@/domains/instruments/commands/establishKomaasFoundation';
import { prisma } from '@/infrastructure/db/prisma';
const headers = { 'Cache-Control': 'no-store' };
export async function POST(request: Request): Promise<Response> {
  if (!isSameOriginMutation(request)) return Response.json({error:'INVALID_ORIGIN'},{status:403,headers});
  if (process.env.KOMAAS_FOUNDATIONAL_ESTABLISHMENT_ENABLED !== 'true') return Response.json({error:'ESTABLISHMENT_DISABLED'},{status:503,headers});
  if (request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') return Response.json({error:'JSON_REQUIRED'},{status:415,headers});
  const input:unknown=await request.json().catch(()=>null);
  if (!input || typeof input!=='object' || Array.isArray(input)) return Response.json({error:'INVALID_INPUT'},{status:400,headers});
  try { return Response.json(await establishKomaasFoundation(input as EstablishmentInput,prisma),{headers}); }
  catch(error) {
    const code=error instanceof Error?error.message:'UNKNOWN';
    const status=code==='KOMAAS_ESTABLISHMENT_UNAUTHORIZED'?403:409;
    // Never return raw data, decision content, SQL exceptions or user IDs on failure.
    return Response.json({error:status===403?'UNAUTHORIZED':'ESTABLISHMENT_NOT_CONFIRMED'},{status,headers});
  }
}
