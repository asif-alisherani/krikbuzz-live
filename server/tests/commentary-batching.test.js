import test from 'node:test';
import assert from 'node:assert/strict';
import {createBatchedCommentaryGenerator,createCompactBatchedCommentaryGenerator,commentaryOptions,broadcastCommentaryOptions} from '../src/ai/commentary.js';
const balls=[
 {legal:true,bat_runs:4,extra_runs:0,extra_type:null,wicket_type:null},
 {legal:false,bat_runs:0,extra_runs:1,extra_type:'WIDE',wicket_type:null},
 {legal:true,bat_runs:0,extra_runs:0,extra_type:null,wicket_type:'BOWLED'},
];
const row=i=>({i,lead:0,outcome:1,closing:0});
test('one provider call yields a distinct verified line for every ball, even if returned out of order',async()=>{
 let calls=0;
 const generate=createBatchedCommentaryGenerator(async args=>{
  calls++;
  assert.equal(JSON.parse(args.text).balls.length,3);
  return {choices:[row(2),row(0),row(1)]};
 });
 assert.deepEqual(await generate(balls),balls.map(b=>commentaryOptions(b)[1]));
 assert.equal(calls,1);
});
test('malformed, duplicate, missing and hallucinated batch outputs are rejected',async()=>{
 for(const choices of [
  [row(0),row(1)], [row(0),row(0),row(2)],
  [row(0),row(1),{...row(2),outcome:99}],
  [row(0),row(1),{...row(2),text:'Invented 99 runs'}],
  [row(0),row(1),{...row(2),i:-1}]
 ]) await assert.rejects(createBatchedCommentaryGenerator(async()=>({choices}))(balls),/Unverified/);
});

test('compact batches make grounded selections and isolate invalid items',async()=>{
 let calls=0;
 const generate=createCompactBatchedCommentaryGenerator(async args=>{
  calls++;assert.equal(JSON.parse(args.text).balls.length,3);
  assert.equal(args.schema.properties.choices.minItems,3);
  return {choices:[0,99,1]};
 });
 assert.deepEqual(await generate(balls),[broadcastCommentaryOptions(balls[0])[0],null,broadcastCommentaryOptions(balls[2])[1]]);
 assert.equal(calls,1);
 for(const output of [{choices:[0,1]},{choices:[0,1,0],extra:'fake'},{choices:'0,1,0'}])await assert.rejects(createCompactBatchedCommentaryGenerator(async()=>output)(balls),/Unverified/);
});

test('broadcast commentary uses only stored names, dismissal and score',async()=>{
 const ball={...balls[2],commentaryParticipants:{bowler:'Akash Rao',batter:'Rohan Menon'},score_after:{runs:19,wickets:2,legalBalls:8}};
 const generate=createCompactBatchedCommentaryGenerator(async args=>{assert.equal(args.text.includes('Rohan Menon'),false);return {choices:[0]}});
 assert.equal((await generate([ball]))[0],'Akash Rao to Rohan Menon: Bowled! The batter is out. Score: 19/2 after 1.2 overs.');
 assert.match(broadcastCommentaryOptions(balls[0])[0],/Four runs/);
});
