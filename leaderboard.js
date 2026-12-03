(()=>{'use strict';
const BOARD_ID='all-time-v1';
const QUEUE_KEY='rico-volley-shared-auto-queue-v1';
const SENT_KEY='rico-volley-shared-bests-v2';
const SDK='https://www.gstatic.com/firebasejs/11.6.1/';
const configured=()=>Boolean(window.RICO_FIREBASE_CONFIG?.projectId);
const $=id=>document.getElementById(id);
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key)||'null')??fallback}catch{return fallback}};
function save(key,value){try{localStorage.setItem(key,JSON.stringify(value))}catch{}}
const validAlias=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9 _-]{0,17}$/.test(value);
// Keep the existing Firestore rules. Use the display name when it fits;
// strip accents in Latin names, and fall back rather than publishing emails or invalid text.
function publicName(value){
 const name=String(value??'').trim().replace(/\s+/g,' ');
 if(!name||name==='PLAYER')return 'Player 1';
 if(validAlias(name))return name;
 const plain=name.normalize('NFD').replace(/\p{M}/gu,'').replace(/['’.]/g,'');
 return validAlias(plain)?plain:'Player 1';
}
const better=(metric,next,current)=>!current||(metric==='match'?next<current:next>current);
const validBoard=b=>b&&b.id===BOARD_ID&&Number.isSafeInteger(b.startedAtMs)&&b.startedAtMs>0;
const time=value=>{const seconds=Math.floor(Math.max(0,value)/1000);return String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0')};
let connecting=null, signing=null, api=null, active=null, stopConfig=null, stopBoard=null, boardVersion=0, flushing=null,flushAgain=false;


async function connect(){
 if(api)return api;
 if(!connecting)connecting=(async()=>{
  const [appMod,authMod,dbMod]=await Promise.all([import(SDK+'firebase-app.js'),import(SDK+'firebase-auth.js'),import(SDK+'firebase-firestore.js')]);
  const app=appMod.initializeApp(window.RICO_FIREBASE_CONFIG);
  api={auth:authMod.getAuth(app),db:dbMod.getFirestore(app),authMod,dbMod};
  return api;
 })().catch(e=>{connecting=null;throw e});
 return connecting;
}
async function identity(){
 const {auth,authMod}=await connect();
 if(!signing)signing=(async()=>{
  await auth.authStateReady();
  return auth.currentUser??(await authMod.signInAnonymously(auth)).user;
 })().finally(()=>{signing=null});
 return signing;
}
function listMessage(text){
 const el=document.createElement('p');el.className='history-empty';el.textContent=text;
 $('championshipList').replaceChildren(el);
}
function row(rank,data){
 const el=document.createElement('div');el.className='championship-row';el.setAttribute('role','listitem');
 const place=document.createElement('span');place.textContent=String(rank);
 const name=document.createElement('strong');name.textContent=data.alias;
 const duration=document.createElement('time');duration.textContent=time(data.durationMs);
 el.append(place,name,duration);return el;
}
function watchBoard(){
 const mark=++boardVersion;stopBoard?.();stopBoard=null;
 if($('championshipPanel').hidden||!api||!active)return;
 const board=active,metric=$('championshipMetric').value,difficulty=$('championshipDifficulty').value;
 const {db,dbMod}=api;
 $('championshipStatus').textContent='Loading all-time standings…';listMessage('Loading standings…');
 const q=dbMod.query(dbMod.collection(db,'leaderboards',board.id,'categories',metric+'-'+difficulty,'scores'),dbMod.orderBy('durationMs',metric==='match'?'asc':'desc'),dbMod.limit(10));
 stopBoard=dbMod.onSnapshot(q,{includeMetadataChanges:true},snap=>{
  if(mark!==boardVersion)return;
  if(snap.metadata.fromCache){
   $('championshipStatus').textContent='Waiting for a live connection…';listMessage('Connect to see the current standings.');return;
  }
  const data=snap.docs.map(d=>d.data());
  $('championshipStatus').textContent='All-time · '+data.length+' ranked '+(data.length===1?'player':'players');
  if(data.length)$('championshipList').replaceChildren(...data.map((d,i)=>row(i+1,d)));
  else listMessage('No records yet. Play a new match to get on the board.');
 },()=>{
  if(mark!==boardVersion)return;
  $('championshipStatus').textContent='Standings are unavailable.';listMessage('Check your connection and try Refresh.');
 });
}
async function watchConfig(){
 if(!configured()||stopConfig)return;
 const {db,dbMod}=await connect();
 if(stopConfig)return;
 stopConfig=dbMod.onSnapshot(dbMod.doc(db,'leaderboard','config'),{includeMetadataChanges:true},snap=>{
  if(snap.metadata.fromCache)return;
  const before=active?.id;const data=snap.data();
  active=validBoard(data)?data:null;
  if(!active){++boardVersion;stopBoard?.();stopBoard=null;$('championshipStatus').textContent='The all-time leaderboard is not open yet.';listMessage('Local timer history is unchanged.');return;}
  if(active.id!==before||!stopBoard)watchBoard();
  flush().catch(()=>{});
 },()=>{
  active=null;stopConfig?.();stopConfig=null;++boardVersion;stopBoard?.();stopBoard=null;
  $('championshipStatus').textContent='The online leaderboard could not be reached.';listMessage('Try Refresh later.');
 });
}
function submit(metric,entry,alias){
 if(!configured()||!validAlias(alias)||entry.mode!=='ai')return;
 if(!['match','rally'].includes(metric)||!['easy','normal','hard'].includes(entry.difficulty))return;
 if(!Number.isSafeInteger(entry.durationMs)||entry.durationMs<=0||entry.durationMs>3600000||
    !Number.isSafeInteger(entry.startedAt)||entry.startedAt<=0||(active&&entry.startedAt<active.startedAtMs))return;
 const record={eventId:entry.id,boardId:BOARD_ID,metric,difficulty:entry.difficulty,durationMs:entry.durationMs,alias,startedAt:entry.startedAt};
 const slot=record.metric+'-'+record.difficulty,sent=read(SENT_KEY,null);
 if(sent?.boardId===record.boardId&&!better(record.metric,record.durationMs,sent.best?.[slot]))return;
 const items=read(QUEUE_KEY,[]).filter(x=>x.boardId===record.boardId);
 const same=x=>x.metric===record.metric&&x.difficulty===record.difficulty;
 if(!better(record.metric,record.durationMs,items.find(same)?.durationMs))return;
 save(QUEUE_KEY,[...items.filter(x=>!same(x)),record]);
 if(navigator.onLine){
  if(!active)watchConfig().catch(()=>{});
  else if(flushing)flushAgain=true;
  else flush().catch(()=>{});
 }
}
async function flush(){
 if(flushing)return flushing;
 if(!configured()||!active||!navigator.onLine)return;
 flushing=(async()=>{
  const {db,dbMod}=await connect(),board=active;
  const pending=read(QUEUE_KEY,[]);
  if(!pending.length)return;
  const user=await identity(), completed=new Set();
  for(const entry of pending){
   if(!active||active.id!==board.id)break;
   if(entry.boardId!==board.id||entry.startedAt<board.startedAtMs){
    completed.add(entry.eventId);continue;
   }
   const ref=dbMod.doc(db,'leaderboards',board.id,'categories',entry.metric+'-'+entry.difficulty,'scores',user.uid);
   try{
    const wrote=await dbMod.runTransaction(db,async tx=>{
     const current=await tx.get(dbMod.doc(db,'leaderboard','config'));
     const config=current.data();
     if(!validBoard(config)||config.id!==entry.boardId||entry.startedAt<config.startedAtMs)return;
     const prev=await tx.get(ref);
     if(!better(entry.metric,entry.durationMs,prev.data()?.durationMs))return prev.data()?.durationMs;
     tx.set(ref,{alias:entry.alias,durationMs:entry.durationMs,matchStartedAtMs:entry.startedAt,updatedAt:dbMod.serverTimestamp()});
     return entry.durationMs;
    });
    if(wrote&&active?.id===entry.boardId){
     const sent=read(SENT_KEY,null),best=sent?.boardId===entry.boardId?sent.best:{};
     save(SENT_KEY,{boardId:entry.boardId,best:{...best,[entry.metric+'-'+entry.difficulty]:wrote}});
    }
    completed.add(entry.eventId);
   }catch(e){
    if(e?.code==='permission-denied')continue;
    break;
   }
  }
  save(QUEUE_KEY,read(QUEUE_KEY,[]).filter(x=>!completed.has(x.eventId)));
 })().finally(()=>{flushing=null;if(flushAgain){flushAgain=false;flush().catch(()=>{});}});
 return flushing;
}
async function refresh(){
 if(!configured()){
  $('championshipStatus').textContent='Online leaderboard is not connected yet.';
  listMessage('You can still play and view timer history on this device.');return;
 }
 if(!navigator.onLine){
  $('championshipStatus').textContent='Offline · connect to see the live board.';
  listMessage('Previously saved personal timer history is still available.');return;
 }
 try{if(active)watchBoard();else listMessage('Connecting to the online board…');await watchConfig();await flush();}
 catch(e){$('championshipStatus').textContent='Unable to connect. Try Refresh later.';}
}
function open(){$('championshipPanel').hidden=false;refresh();$('championshipClose').focus();}
function close(){++boardVersion;stopBoard?.();stopBoard=null;$('championshipPanel').hidden=true;}
let shareFeedbackTimer;
async function share(){
 const url=new URL(location.href);url.hash='';url.search='';
 const button=$('championshipShare'),feedback=$('championshipShareStatus');
 clearTimeout(shareFeedbackTimer);button.removeAttribute('data-copied');
 feedback.textContent='';
 try{
  if(navigator.share)await navigator.share({title:'Rico Volley Championship',url:url.href});
  else{
   await navigator.clipboard.writeText(url.href);
   button.setAttribute('data-copied','');feedback.textContent='Game link copied.';
   shareFeedbackTimer=setTimeout(()=>button.removeAttribute('data-copied'),1600);
  }
 }catch(e){if(e?.name!=='AbortError')feedback.textContent='Could not share the game link.';}
}
window.RicoLeaderboard={submit,open,refresh,publicName};
window.addEventListener('online',()=>{
 if(!$('championshipPanel')?.hidden)refresh();
 else watchConfig().then(flush).catch(()=>{});
});
window.addEventListener('offline',()=>{if(!$('championshipPanel')?.hidden)refresh()});
document.addEventListener('DOMContentLoaded',()=>{
 $('championshipClose').onclick=close;$('championshipRefresh').onclick=refresh;$('championshipShare').onclick=share;
 $('championshipMetric').onchange=refresh;$('championshipDifficulty').onchange=refresh;
 $('championshipPanel').addEventListener('pointerdown',event=>{if(event.target===$('championshipPanel'))close()});
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!$('championshipPanel').hidden)close()});
 if(navigator.onLine&&read(QUEUE_KEY,[]).length)watchConfig().catch(()=>{});
});
})();
