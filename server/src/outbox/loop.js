/** Drive one batch at a time; shutdown waits for the current batch before cleanup. */
export function createOutboxLoop({dispatch,monitor,schedule=setTimeout,cancel=clearTimeout,cleanup}){
 let stopping=false,timer=null,inFlight=null,shutdownPromise=null;
 async function run(){
  if(stopping)return;timer=null;
  inFlight=Promise.resolve().then(dispatch);
  try {const count=await inFlight;monitor.success();if(!stopping)timer=schedule(run,count===100?0:100)}
  catch {monitor.failure();console.error('Outbox batch failed');if(!stopping)timer=schedule(run,1000)}
  finally {inFlight=null}
 }
 return {
  start(){if(stopping||inFlight||timer)throw Error('Outbox loop already started or stopped');void run()},
  stop(){if(shutdownPromise)return shutdownPromise;stopping=true;monitor.close();if(timer)cancel(timer);shutdownPromise=(async()=>{if(inFlight)await inFlight.catch(()=>{});await cleanup()})();return shutdownPromise}
 };
}
