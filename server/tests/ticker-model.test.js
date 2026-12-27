import {test} from 'node:test';import assert from 'node:assert/strict';import {tickerModel} from '../../client/src/ticker-model.js';
const match={status:'LIVE',teamA:{short_name:'JAI'},teamB:{shortName:'MUM'},score:{runs:41,wickets:2,legal_balls:8}};
test('ticker uses recorded snapshot and labels freshness and innings transitions',()=>{
 assert.deepEqual(tickerModel(match,'live',false,'ready'),{label:'Live simulation',teams:'JAI vs MUM',score:'41/2 · 1.2 overs'});
 assert.equal(tickerModel(match,'reconnecting',false,'ready').label,'Reconnecting');
 assert.equal(tickerModel(match,'live',true,'ready').label,'Saved snapshot');
 assert.deepEqual(tickerModel({...match,transitioning:true},'live',false,'ready'),{label:'Updating innings',teams:'JAI vs MUM',score:null});
 assert.equal(tickerModel({...match,score:{runs:1,wickets:0,legal_balls:-1}},'live',false,'ready').score,null);
 assert.equal(tickerModel(null,'unavailable',false,'ready').label,'Match unavailable');
});
test('Hindi ticker changes display labels without altering scores',()=>{assert.deepEqual(tickerModel(match,'live',false,'ready','hi'),{label:'Live simulation',teams:'JAI बनाम MUM',score:'41/2 · 1.2 ओवर'});assert.equal(tickerModel(match,'live',false,'ready').teams,'JAI vs MUM')});
