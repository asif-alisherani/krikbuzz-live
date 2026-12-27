// Narrow static guard, not proof of translation accuracy, runtime coverage or accessibility.
const fs=require('node:fs'),parser=require('@babel/parser');
const parse=path=>parser.parse(fs.readFileSync(path,'utf8'),{sourceType:'module',plugins:['jsx']});
const root=parse('client/src/main.jsx'),dict=new Set();
for(const file of ['screens-hi.js','errors-hi.js','alerts-hi.js','auth-hi.js'])for(const prop of parse('client/src/'+file).program.body[0].declaration.declarations[0].init.properties)if(prop.key.type==='StringLiteral')dict.add(prop.key.value);
const allowed=new Set(['Choose your language / अपनी भाषा चुनें','Choose a language to continue. You can change it later. / आगे बढ़ने के लिए भाषा चुनें। आप इसे बाद में बदल सकते हैं।','Language / भाषा','English','krikbuzz','live','krikbuzz live','Krikbuzz Live']);
const errors=[];
function harvest(n){if(!n||typeof n!=='object')return;if(n.type==='StringLiteral'&&n.value.length>4&&!dict.has(n.value))errors.push(`Unmapped UI/error message: ${n.value}`);for(const[k,v]of Object.entries(n)){if(['loc','start','end','extra'].includes(k))continue;if(Array.isArray(v))v.forEach(harvest);else if(v&&typeof v==='object')harvest(v)}}
function walk(n){if(!n||typeof n!=='object')return;
 if(n.type==='JSXText'){const text=n.value.replace(/\s+/g,' ').trim();if(/[A-Za-z]/.test(text)&&!allowed.has(text))errors.push(`Raw JSX text: ${text}`)}
 if(n.type==='JSXAttribute'&&['aria-label','title','alt','placeholder'].includes(n.name.name)&&n.value?.type==='StringLiteral'&&/[A-Za-z]/.test(n.value.value))errors.push(`Raw ${n.name.name}: ${n.value.value}`);
 if(['NewExpression','CallExpression'].includes(n.type)&&n.callee?.type==='Identifier'&&['Error','setError','setNotice','setMessage'].includes(n.callee.name))n.arguments.forEach(harvest);
 for(const[k,v]of Object.entries(n)){if(['loc','start','end','extra'].includes(k))continue;if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object')walk(v)}
}
walk(root);if(errors.length){console.error([...new Set(errors)].join('\n'));process.exitCode=1}else console.log('Hindi static guard passed: no unapproved raw JSX/accessible labels or unmapped literal UI errors. Dynamic strings, semantics and real accessibility remain separate checks.');
