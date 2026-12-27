import test from 'node:test';
import assert from 'node:assert/strict';
import {matchWebSocketUrl} from '../src/websocket-url.js';
test('same-origin Docker and Vite connections remain supported',()=>{
 assert.equal(matchWebSocketUrl({location:{origin:'http://localhost:5173',protocol:'http:'},matchId:'demo',since:42}),'ws://localhost:5173/ws?matchId=demo&since=42');
});
test('Vercel frontend connects directly to the secure API with replay cursor',()=>{
 assert.equal(matchWebSocketUrl({origin:'https://api.example.com',location:{protocol:'https:'},matchId:'demo',since:42}),'wss://api.example.com/ws?matchId=demo&since=42');
});
test('unsafe origins and HTTPS downgrade are rejected',()=>{
 for(const origin of ['http://api.example.com','https://user:pass@api.example.com','https://api.example.com/path','https://api.example.com/?x=1','javascript:alert(1)']){
  assert.throws(()=>matchWebSocketUrl({origin,location:{protocol:'https:'},matchId:'demo',since:0}));
 }
});
