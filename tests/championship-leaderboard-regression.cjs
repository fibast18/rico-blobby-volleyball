'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),vm=require('node:vm');
const page=fs.readFileSync('index.html','utf8');
const client=fs.readFileSync('leaderboard.js','utf8');
const rules=fs.readFileSync('firestore.rules','utf8');
const deployment=JSON.parse(fs.readFileSync('firebase.json','utf8'));
for(const name of ['match','rally'])
 assert(page.includes("window.RicoLeaderboard.submit('"+name+"',entry,matchPublicName)"));
assert(page.includes('Eligible AI times post publicly as'));
assert(page.includes('aria-describedby="leaderboardNotice"'));
assert(page.includes("matchPublicName=typeof v.matchPublicName==='string'?v.matchPublicName:null"));
assert(page.includes('difficulty:championshipDifficulty()')&&page.includes('startedAt:matchStartedAt'));
assert.doesNotMatch(page,/Join leaderboard|championshipAlias|Public nickname/i);
const panel=page.split('<div id="championshipPanel"')[1].split('</section>')[0];
const toolbar=panel.split('<div class="championship-controls"')[1].split('</div>')[0];
for(const id of ['championshipMetric','championshipDifficulty','championshipRefresh','championshipShare'])
 assert(toolbar.includes('id="'+id+'"'),id+' belongs in the compact control row');
assert.match(toolbar,/id="championshipRefresh"[^>]+aria-label="Refresh leaderboard"[^>]*><svg/);
assert.match(toolbar,/id="championshipShare"[^>]+aria-label="Share game link"[^>]*><svg/);
assert.doesNotMatch(panel,/championship-personal|championship-actions|class="championship-note"/);
assert.match(panel,/aria-label="All-time Top 10"/);
assert(!deployment.functions);
assert(rules.includes('request.auth.uid == uid'));
assert(rules.includes('s.matchStartedAtMs >= current().startedAtMs'));
assert(rules.includes('request.query.limit <= 10'));
const QUEUE='rico-volley-shared-auto-queue-v1', OLD_QUEUE='rico-volley-shared-queue-v2';
const OLD_GAME='rico-blobby-time-history-v1';
const exampleHistory='{"matches":[{"playerName":"Saved locally"}],"points":[]}';
async function run(){
 const started=Date.now()-5000,store=new Map([[OLD_GAME,exampleHistory],[OLD_QUEUE,'[{"alias":"Former nickname"}]']]);
 const elements={},ready=[],listeners={},posts=new Map(),subscriptions=new Map();
 const config={id:'all-time-v1',startedAtMs:started};
 const div=()=>({append(){},setAttribute(){},replaceChildren(){}});
 const auth={currentUser:undefined,async authStateReady(){this.currentUser={uid:'existing-player-uid'};}};
 const dbMod={
  getFirestore:()=>({}),
  collection:(_,...parts)=>parts.join('/'),doc:(_,...parts)=>parts.join('/'),
  query:(path)=>path,orderBy(){},limit(){},
  onSnapshot:(path,_,cb)=>{
   subscriptions.set(path,cb);
   queueMicrotask(()=>cb({metadata:{fromCache:false},data:()=>config,docs:[]}));
   return ()=>subscriptions.delete(path);
  },
  runTransaction:async(_,update)=>update({
   get:async path=>({data:()=>path==='leaderboard/config'?config:posts.get(path)}),
   set:(path,score)=>posts.set(path,score),
  }),
  serverTimestamp:()=>1,
 };
 const sdk=async url=>url.endsWith('firebase-firestore.js')?dbMod:
  url.endsWith('firebase-auth.js')?{getAuth:()=>auth,signInAnonymously(){assert.fail('Should reuse persisted identity');}}:
  {initializeApp:()=>({})};
 const navigator={onLine:false};
 const context={window:{RICO_FIREBASE_CONFIG:{projectId:'test'},addEventListener:(key,cb)=>listeners[key]=cb},
  navigator,localStorage:{getItem:key=>store.get(key)??null,setItem:(key,value)=>store.set(key,value)},
  document:{getElementById:id=>elements[id]??=Object.assign(div(),{hidden:true,value:'',focus(){},addEventListener(){}}),
   addEventListener:(key,cb)=>{if(key==='DOMContentLoaded')ready.push(cb)},createElement:div}, sdk};
 // Swap the SDK loader only; the production submit/queue/transaction code runs unchanged.
 vm.runInNewContext(client.replaceAll('import(SDK','sdk(SDK'),context);
 ready.forEach(cb=>cb());
 const board=context.window.RicoLeaderboard;
 assert.equal(board.publicName('Rico J Pono'),'Rico J Pono');
 assert.equal(board.publicName(''),'Player 1');
 assert.equal(board.publicName('PLAYER'),'Player 1');
 assert.equal(board.publicName('José Dela Cruz'),'Jose Dela Cruz');
 assert.equal(board.publicName('player@example.com'),'Player 1');
 const entry=(id,durationMs,extra={})=>({id,mode:'ai',difficulty:'normal',durationMs,startedAt:started+1000,...extra});
 board.submit('match',entry('old-session',99)); // A match without a public name is private.
 board.submit('rally',entry('wi-fi',9000,{mode:'host'}),'Rico');
 assert.equal(store.has(QUEUE),false);
 board.submit('match',entry('fast',1200),'Rico J Pono');
 board.submit('match',entry('slow',1500),'Another player');
 board.submit('rally',entry('short',700),'Player 1');
 board.submit('rally',entry('long',950),'Player 1');
 board.submit('match',entry('pre-launch',100,{difficulty:'hard',startedAt:started-1}),'Player 1');
 assert.deepEqual(JSON.parse(store.get(QUEUE)).map(x=>[x.eventId,x.alias]),[
  ['fast','Rico J Pono'],['long','Player 1'],['pre-launch','Player 1']
 ]);
 assert.equal(posts.size,0,'Offline scores queue without a join or direct write');
 navigator.onLine=true;
 listeners.online();
 await new Promise(resolve=>setImmediate(resolve));
 const prefix='leaderboards/all-time-v1/categories/';
 const match=posts.get(prefix+'match-normal/scores/existing-player-uid');
 const rally=posts.get(prefix+'rally-normal/scores/existing-player-uid');
 assert.equal(match.alias,'Rico J Pono');
 assert.equal(match.durationMs,1200);
 assert.equal(rally.alias,'Player 1');
 assert.equal(rally.durationMs,950);
 assert.equal(posts.size,2,'Only valid, new, ranked categories post; pre-launch score dropped');
 assert.deepEqual(JSON.parse(store.get(QUEUE)),[]);
 assert.equal(store.get(OLD_GAME),exampleHistory);
 assert.equal(store.get(OLD_QUEUE),'[{"alias":"Former nickname"}]');
 board.submit('match',entry('faster',1100),'New player name');
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(posts.get(prefix+'match-normal/scores/existing-player-uid').alias,'New player name');
 console.log('Automatic public names, anonymous identity reuse, offline replay, record selection and private history passed.');
}
run().catch(error=>{console.error(error);process.exitCode=1;});
