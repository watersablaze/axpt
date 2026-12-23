import { createHash, timingSafeEqual } from 'node:crypto';

export const INSPECTION_WORKER_ID =
  'axpt-document-inspector-01';

type MachineConfig = {
  enabled?: string;
  secret?: string;
};

type MachineIdentity = Readonly<{
  workerId: typeof INSPECTION_WORKER_ID;
}>;

const digest = (value:string) =>
  createHash('sha256').update(value,'utf8').digest();

const validSecret = (value:unknown): value is string =>
  typeof value === 'string' &&
  /^[a-f0-9]{64}$/.test(value) &&
  new Set(value).size >= 8;

// Server-side authentication only.
// Never derive worker identity from request JSON.
// Configuration absence or invalidity denies access.
export function authenticateInspectionMachine(
  authorization:string|null,
  config:MachineConfig = {
    enabled:process.env.AXPT_DOCUMENT_INSPECTION_ENABLED,
    secret:process.env.AXPT_DOCUMENT_INSPECTION_SECRET
  }
):MachineIdentity|null {
  if(config.enabled !== 'true' ||
     !validSecret(config.secret)) return null;

  if(typeof authorization !== 'string' ||
     authorization.length !== 71 ||
     !authorization.startsWith('Bearer ')) return null;

  const presented=authorization.slice(7);
  if(!validSecret(presented)) return null;

  if(!timingSafeEqual(
    digest(presented),
    digest(config.secret)
  )) return null;

  return Object.freeze({
    workerId:INSPECTION_WORKER_ID
  });
}
