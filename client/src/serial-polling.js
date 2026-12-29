// A poll has at most one in-flight request; a slow response is not cancelled
// by a new match delivery. Cleanup cancels both the timer and active request.
export function startSerialPolling(load,{intervalMs=1500,timeoutMs=10000,onError=()=>{}}={}){
 const controller=new AbortController();let timer;
 async function tick(){
  if(controller.signal.aborted)return;
  const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(timeoutMs)]);
  try{await load(signal);if(signal.aborted&&!controller.signal.aborted)throw signal.reason;}
  catch(error){if(!controller.signal.aborted)onError(error);}
  finally{if(!controller.signal.aborted)timer=setTimeout(tick,intervalMs);}
 }
 void tick();
 return ()=>{controller.abort();clearTimeout(timer);};
}
