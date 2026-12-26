import { access } from 'node:fs/promises';
import { constants } from 'node:fs';
import { isAbsolute } from 'node:path';
import { createInspectionMachineClient } from './machine-client';
import { makeClamAVScanner } from './clamav';
import { runInspectionOnce } from './worker';
import { runInspectionLoop } from './worker-loop';

const CERTIFICATE_SHA256=
 '60200e4b4b1b1b7257bb4550487aeb142034341f3300a8526e77a3134a940e9d';

export function readWorkerConfiguration(
 env:NodeJS.ProcessEnv
){
 function required(name:string):string{
  const value=env[name];

  if(!value||value.trim()!==value)
   throw Error('MISSING_OR_INVALID_'+name);

  return value;
 }

 function absolute(name:string):string{
  const value=required(name);

  if(!isAbsolute(value))
   throw Error('INVALID_PATH_'+name);

  return value;
 }

 // Worker authority must remain separate from application custody.
 for(const name of [
  'DATABASE_URL',
  'DIRECT_URL',
  'POSTGRES_URL',
  'POSTGRES_PRISMA_URL',
  'POSTGRES_URL_NON_POOLING',
  'BLOB_READ_WRITE_TOKEN',
  'SIGNING_SECRET',
  'LOG_SECRET'
 ]){
  if(env[name])
   throw Error('FORBIDDEN_WORKER_CREDENTIAL');
 }

 const host=required('AXPT_INSPECTION_STORAGE_HOST');

 if(!/^[a-z0-9-]+\.private\.blob\.vercel-storage\.com$/.test(host))
  throw Error('INVALID_STORAGE_HOST');

 return {
  host,
  machine:{
   controlOrigin:required('AXPT_INSPECTION_CONTROL_ORIGIN'),
   secret:required('AXPT_DOCUMENT_INSPECTION_SECRET')
  },
  scanner:{
   cvdDirectory:absolute('AXPT_INSPECTION_DEFINITIONS'),
   clamscan:absolute('AXPT_INSPECTION_CLAMSCAN'),
   sigtool:absolute('AXPT_INSPECTION_SIGTOOL'),
   certificateFile:absolute('AXPT_INSPECTION_CERTIFICATE'),
   certificateSha256:CERTIFICATE_SHA256
  }
 };
}

export async function runWorkerService(
 env:NodeJS.ProcessEnv,
 signal:AbortSignal
):Promise<void>{
 const config=readWorkerConfiguration(env);

 const client=createInspectionMachineClient(config.machine);

 await Promise.all([
  access(config.scanner.cvdDirectory,constants.R_OK|constants.X_OK),
  access(config.scanner.clamscan,constants.X_OK),
  access(config.scanner.sigtool,constants.X_OK),
  access(config.scanner.certificateFile,constants.R_OK)
 ]);

 const scan=makeClamAVScanner(config.scanner);

 await runInspectionLoop({
  signal,

  execute:async()=>{
   const processed=await runInspectionOnce(
    client,
    config.host,
    scan
   );

   return processed?'PROCESSED':'IDLE';
  },

  report:event=>{
   process.stdout.write(
    JSON.stringify({
     time:new Date().toISOString(),
     service:'axpt-document-inspector-01',
     event
    })+'\n'
   );
  }
 });
}
