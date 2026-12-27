/**
 * Local supervisor service behind the same-UID capability trust boundary.
 * Activation is gated at the process entrypoint (supervisorServerGate);
 * never run beside independently managed workers.
 */
import {WorkerController,supervisedWorkers} from './worker-controller.js';import {acquireSupervisorOwnership} from './ownership.js';import {startSupervisorTransport} from './local-transport.js';import {executeWorkerRequest} from './request-executor.js';
export async function startDevelopmentSupervisor({db,connectionString,socketPath,secret,nodeEnv,mode,explicitOptIn,isolatedWorkersConfirmed}){
 if(!db||explicitOptIn!==true||isolatedWorkersConfirmed!==true||!['test','development','production'].includes(nodeEnv)||!['development','competition'].includes(mode))throw Error('Supervisor service is disabled');
 const controller=new WorkerController({nodeEnv,mode,explicitOptIn:true,stopTimeoutMs:20000});let lost=false,transport;
 const ownership=await acquireSupervisorOwnership({connectionString,nodeEnv,mode,onLost:()=>{lost=true;controller.close();void transport?.close().catch(()=>{})}});
 try{
  transport=await startSupervisorTransport({socketPath,secret,nodeEnv,mode,execute:async (id,ownerId)=>{
   if(ownerId!==ownership.ownerId)throw Error('Supervisor ownership mismatch');
   if(lost)throw Error('Ownership lost');ownership.assertOwned();
   const fenced={action:async(worker,action)=>{ownership.assertOwned();const result=await controller.action(worker,action);ownership.assertOwned();return result}};
   return executeWorkerRequest({db,controller:fenced,id,mode});
  }});
 }catch(e){await ownership.releaseClean({childrenDrained:true}).catch(()=>ownership.abandon());throw e}
 let stopping=false;
 return {async close(){
  if(stopping)throw Error('Shutdown already in progress');stopping=true;
  try{await transport.close();if(lost)throw Error('Ownership lost');for(const worker of supervisedWorkers)if(controller.state(worker)==='managed')await controller.action(worker,'stop');controller.close();await ownership.releaseClean({childrenDrained:true})}
  catch(e){controller.close();await ownership.abandon().catch(()=>{});throw e}
 }};
}
