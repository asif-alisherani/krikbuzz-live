import {parentPort,workerData} from 'node:worker_threads';
import {estimateWin} from './probability-model.js';
try{parentPort.postMessage({result:estimateWin(workerData)})}catch(e){parentPort.postMessage({error:e.message})}
