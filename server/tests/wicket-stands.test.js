import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recordedWicketStands} from '../src/matches/analytics.js';
const b=(bat_runs,extra_runs,legal,wicket_type=null)=>({bat_runs,extra_runs,legal,wicket_type});
test('wicket stands include extras and illegal deliveries, and stop at each wicket',()=>{
 const rows=[b(0,1,false),b(2,1,false),b(1,0,true,'RUN_OUT'),b(0,0,true,'CAUGHT'),b(4,0,true)];
 assert.deepEqual(recordedWicketStands(rows,false),[
  {wicket:1,runs:5,legalBalls:1,deliveries:3,end:'WICKET'},
  {wicket:2,runs:0,legalBalls:1,deliveries:1,end:'WICKET'},
  {wicket:3,runs:4,legalBalls:1,deliveries:1,end:'ONGOING'}]);
 assert.equal(recordedWicketStands(rows,true).at(-1).end,'INNINGS_END');
 assert.deepEqual(recordedWicketStands([],true),[]);
 assert.equal(recordedWicketStands([b(0,0,true,'CAUGHT')],true).length,1);
});
