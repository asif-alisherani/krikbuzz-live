// Bounded static audit: only literal fourth arguments to the shared fail() helper.
// Dynamic strings, direct JSON responses, translation quality and accessibility need separate review.
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';import {parse} from '@babel/parser';import {errorsHi} from '../client/src/errors-hi.js';import {screensHi} from '../client/src/screens-hi.js';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),found=new Set();
function visit(n){if(!n||typeof n!=='object')return;if(n.type==='CallExpression'&&n.callee?.type==='Identifier'&&n.callee.name==='fail'&&n.arguments[3]?.type==='StringLiteral')found.add(n.arguments[3].value);for(const [k,v] of Object.entries(n)){if(['start','end','loc','extra'].includes(k))continue;if(Array.isArray(v))v.forEach(visit);else if(v&&typeof v==='object')visit(v)}}
function files(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(d=>d.isDirectory()?files(path.join(dir,d.name)):d.name.endsWith('.js')?[path.join(dir,d.name)]:[])}
for(const file of files(path.join(root,'server/src')))visit(parse(fs.readFileSync(file,'utf8'),{sourceType:'module'}));
const missing=[...found].filter(x=>!Object.hasOwn(errorsHi,x)&&!Object.hasOwn(screensHi,x)).sort();if(missing.length){console.error('Unmapped static fail() messages:\n'+missing.join('\n'));process.exitCode=1}else console.log(`Hindi server error guard passed: ${found.size} literal fail() messages mapped. Dynamic and direct responses are not covered.`);
