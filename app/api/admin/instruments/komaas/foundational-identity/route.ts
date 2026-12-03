import { isSameOriginMutation } from '@/domains/auth/isSameOriginMutation';
import { ensureKomaasParticipantIdentity } from '@/domains/instruments/commands/ensureKomaasParticipantIdentity';
import { prisma } from '@/infrastructure/db/prisma';

const headers = {'Cache-Control':'no-store'};
/** One fixed, purpose-bound identity. No caller-supplied entitlement or target ID. */
export async function POST(request:Request):Promise<Response> {
  if (!isSameOriginMutation(request)) return Response.json({error:'INVALID_ORIGIN'},{status:403,headers});
  if (process.env.KOMAAS_FOUNDATIONAL_IDENTITY_ENABLED !== 'true')
    return Response.json({error:'IDENTITY_DISABLED'},{status:503,headers});
  if (request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json')
    return Response.json({error:'JSON_REQUIRED'},{status:415,headers});
  const body:unknown = await request.json().catch(()=>null);
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).length !== 0)
    return Response.json({error:'EMPTY_JSON_OBJECT_REQUIRED'},{status:400,headers});
  try { return Response.json(await ensureKomaasParticipantIdentity(prisma),{headers}); }
  catch(error) {
    const unauthorized = error instanceof Error && error.message === 'KOMAAS_IDENTITY_UNAUTHORIZED';
    return Response.json({error:unauthorized?'UNAUTHORIZED':'IDENTITY_NOT_CONFIRMED'},
      {status:unauthorized?403:409,headers});
  }
}
