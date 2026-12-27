import {claimWorkerRequest,finishWorkerRequest} from './request-ledger.js';
/**
 * Acknowledgement-gated execution primitive (development or acknowledged competition). This does not own leader
 * election, transport, authorization, process recovery, or a scheduler. Do
 * not expose it until those independent security boundaries are implemented.
 */
export async function executeWorkerRequest({db,controller,id,mode}){
 if(!['development','competition'].includes(mode))throw Object.assign(Error('Worker control restricted'),{code:'MODE_RESTRICTED'});
 // A claim and its audit commit before any external side effect occurs.
 const claim=await claimWorkerRequest(db,{id,mode});
 if(!claim)return {status:'NOT_CLAIMED'};
 if(!claim.claimToken)return {status:claim.status};
 let outcome,result;
 try{result=await controller.action(claim.worker,claim.action);outcome='SUCCEEDED'}
 catch{outcome='UNKNOWN'}
 // A lost finalization leaves CLAIMED. Never retry the action automatically.
 try{
  const recorded=await finishWorkerRequest(db,{id,claimToken:claim.claimToken,outcome,mode});
  if(!recorded)return {status:'UNKNOWN',audit:'UNCONFIRMED'};
 }catch{return {status:'UNKNOWN',audit:'UNCONFIRMED'}}
 return {status:outcome,audit:'RECORDED',...(outcome==='SUCCEEDED'?{result}: {})};
}
