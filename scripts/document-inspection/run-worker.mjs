import {registerHooks} from 'node:module';

registerHooks({
 resolve(specifier,context,next){
  try{return next(specifier,context)}
  catch(error){
   if(error.code==='ERR_MODULE_NOT_FOUND'&&
      specifier.startsWith('.')&&!specifier.endsWith('.ts'))
    return next(specifier+'.ts',context);
   throw error;
  }
 }
});

const controller=new AbortController();
const stop=()=>controller.abort();

process.on('SIGTERM',stop);
process.on('SIGINT',stop);

try{
 if(process.versions.node.split('.')[0]!=='24')
  throw Error('UNSUPPORTED_NODE_RUNTIME');

 if(process.env.NODE_TLS_REJECT_UNAUTHORIZED==='0')
  throw Error('UNSAFE_TLS_CONFIGURATION');

 if(process.env.AXPT_INSPECTION_RUN!=='true')
  throw Error('WORKER_ACTIVATION_DISABLED');

 const {runWorkerService}=await import(
  '../../src/domains/security/document-inspection/worker-service.ts'
 );

 await runWorkerService(process.env,controller.signal);
}catch{
 // Do not emit credentials, signed URLs, or internal exceptions.
 process.stderr.write('WORKER_STARTUP_OR_RUNTIME_FAILED\n');
 process.exitCode=1;
}finally{
 process.removeListener('SIGTERM',stop);
 process.removeListener('SIGINT',stop);
}
