import {parentPort,workerData} from 'node:worker_threads';
import {evaluateRecordedCycle} from './probability-evaluation.js';
import {estimateWin} from './probability-model.js';
try{const {cycle,innings,balls,fixture,lineups}=workerData;parentPort.postMessage({result:evaluateRecordedCycle(cycle,innings,balls,fixture,lineups,estimateWin,[6,12,18,24])})}catch{parentPort.postMessage({error:'Replay unavailable'})}
