export type CycleResult='PROCESSED'|'IDLE';

export type LoopEvent=
  | 'WORKER_STARTED'
  | 'INSPECTION_PROCESSED'
  | 'QUEUE_IDLE'
  | 'CYCLE_FAILED'
  | 'WORKER_STOPPED';

type Wait=(ms:number,signal:AbortSignal)=>Promise<void>;

export const LOOP_INTERVALS=Object.freeze({
  processed:2000,
  idle:30000,
  failureBase:15000,
  failureMax:120000
});

export function waitForNextCycle(
  ms:number,
  signal:AbortSignal
):Promise<void>{
  if(signal.aborted)return Promise.resolve();

  return new Promise(resolve=>{
    let timer:ReturnType<typeof setTimeout>;

    const finish=()=>{
      clearTimeout(timer);
      signal.removeEventListener('abort',finish);
      resolve();
    };

    timer=setTimeout(finish,ms);

    signal.addEventListener('abort',finish,{once:true});

    if(signal.aborted)finish();
  });
}

export async function runInspectionLoop(options:{
  execute:()=>Promise<CycleResult>;
  signal:AbortSignal;
  report?:(event:LoopEvent)=>void;
  wait?:Wait;
}):Promise<void>{
  const wait=options.wait??waitForNextCycle;

  function report(event:LoopEvent){
    // Diagnostics must not interrupt custody execution.
    try{options.report?.(event)}catch{}
  }

  let failures=0;

  report('WORKER_STARTED');

  try{
    while(!options.signal.aborted){
      let delay:number;

      try{
        const result=await options.execute();

        if(result!=='PROCESSED'&&result!=='IDLE')
          throw Error('INVALID_CYCLE_RESULT');

        failures=0;

        if(result==='PROCESSED'){
          report('INSPECTION_PROCESSED');
          delay=LOOP_INTERVALS.processed;
        }else{
          report('QUEUE_IDLE');
          delay=LOOP_INTERVALS.idle;
        }
      }catch{
        // Do not emit raw exceptions or retry completion here.
        failures=Math.min(failures+1,4);

        delay=Math.min(
          LOOP_INTERVALS.failureBase*2**(failures-1),
          LOOP_INTERVALS.failureMax
        );

        report('CYCLE_FAILED');
      }

      if(options.signal.aborted)break;

      await wait(delay,options.signal);
    }
  }finally{
    report('WORKER_STOPPED');
  }
}
