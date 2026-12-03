const fs=require('fs');
const assert=require('assert');
const vm=require('vm');
const page=fs.readFileSync('index.html','utf8');
const client=fs.readFileSync('leaderboard.js','utf8');
const rules=fs.readFileSync('firestore.rules','utf8');
const deployment=JSON.parse(fs.readFileSync('firebase.json','utf8'));
assert(page.includes('Rico Volley Championship'));
assert(page.includes("window.RicoLeaderboard.submit('match',entry)"));
assert(page.includes("window.RicoLeaderboard.submit('rally',entry)"));
assert(page.includes('difficulty:championshipDifficulty()'));
assert(page.includes('startedAt:matchStartedAt'));
assert(page.includes('Joining is optional'));
assert(client.includes('rico-volley-shared-queue-v2'));
assert(!client.includes('rico-volley-championship-queue-v1'));
assert(client.includes('dbMod.onSnapshot'));
assert.match(page,/All-time Top 10/);
assert.doesNotMatch(client,/season/i);
assert(client.includes("metric==='match'?next<current:next>current"));
assert(client.includes('entry.boardId!==board.id'));
assert(rules.includes('request.auth.uid == uid'));
assert(rules.includes('current().id == leagueId'));
assert(rules.includes('s.matchStartedAtMs >= current().startedAtMs'));
assert(rules.includes('request.query.limit <= 10'));
assert(!deployment.functions);
let stored=[],fields={};
const div=()=>({append(){},setAttribute(){},replaceChildren(){}}),onReady=[];
const context={window:{RICO_FIREBASE_CONFIG:null,addEventListener(){}},
 navigator:{onLine:false},localStorage:{setItem:(...x)=>stored.push(x),getItem:()=>null},
 document:{getElementById:id=>fields[id]??=(Object.assign(div(),{hidden:true,value:'',focus(){},addEventListener(){}})),
 addEventListener:(name,cb)=>{if(name==='DOMContentLoaded')onReady.push(cb)},createElement:div}};
vm.runInNewContext(client,context);
onReady.forEach(cb=>cb());
context.window.RicoLeaderboard.submit('match',{id:'m',difficulty:'normal',durationMs:1000,startedAt:Date.now()});
assert.equal(stored.length,0,'must not queue a score without an opt-in and a live board');
context.window.RicoLeaderboard.open();
assert.match(fields.championshipStatus.textContent,/not connected/);
console.log('Championship leaderboard checks passed.');
