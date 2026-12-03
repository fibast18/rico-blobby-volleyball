(()=>{'use strict';
const QUEUE_KEY='rico-volley-shared-queue-v2';
const OPT_KEY='rico-volley-shared-player-v2';
const SENT_KEY='rico-volley-shared-bests-v2';
const SDK='https://www.gstatic.com/firebasejs/11.6.1/';
const configured=()=>Boolean(window.RICO_FIREBASE_CONFIG?.projectId);
const $=id=>document.getElementById(id);
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key)||'null')??fallback}catch{return fallback}};
function save(key,value){try{localStorage.setItem(key,JSON.stringify(value))}catch{}}
const clean=value=>String(value??'').trim().replace(/\s+/g,' ').slice(0,18);
const validAlias=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9 _-]{0,17}$/.test(value);
const better=(metric,next,current)=>!current||(metric==='match'?next<current:next>current);
const validSeason=s=>s&&/^season-[1-9][0-9]*$/.test(s.id)&&typeof s.name==='string'&&s.name.length>0&&s.name.length<=40&&Number.isSafeInteger(s.startedAtMs)&&s.startedAtMs>0;
const time=value=>{const seconds=Math.floor(Math.max(0,value)/1000);return String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0')};
let connecting=null, signing=null, api=null, active=null, stopSeason=null, stopBoard=null, boardVersion=0, flushing=null,flushAgain=false;
let opt=read(OPT_KEY,null);
if(!validAlias(opt?.alias)||!Number.isSafeInteger(opt.since))opt=null;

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
 if(auth.currentUser)return auth.currentUser;
 if(!signing)signing=authMod.signInAnonymously(auth).then(cred=>cred.user).finally(()=>{signing=null});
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
function preferences(){
 $('championshipAlias').value=opt?.alias??'';
 $('championshipLeave').hidden=!opt;
 $('championshipJoin').textContent=opt?'Save nickname':'Join leaderboard';
 $('championshipPersonal').textContent=opt?'Sharing new eligible scores as '+opt.alias:'Viewing only · personal records stay on this device';
}
function watchBoard(){
 const mark=++boardVersion;stopBoard?.();stopBoard=null;
 if($('championshipPanel').hidden||!api||!active)return;
 const season=active,metric=$('championshipMetric').value,difficulty=$('championshipDifficulty').value;
 const {db,dbMod}=api;
 $('championshipStatus').textContent='Loading '+season.name+'…';listMessage('Loading standings…');
 const q=dbMod.query(dbMod.collection(db,'seasons',season.id,'boards',metric+'-'+difficulty,'scores'),dbMod.orderBy('durationMs',metric==='match'?'asc':'desc'),dbMod.limit(10));
 stopBoard=dbMod.onSnapshot(q,{includeMetadataChanges:true},snap=>{
  if(mark!==boardVersion)return;
  if(snap.metadata.fromCache){
   $('championshipStatus').textContent='Waiting for a live connection…';listMessage('Connect to see the current standings.');return;
  }
  const data=snap.docs.map(d=>d.data());
  $('championshipStatus').textContent=season.name+' · '+data.length+' ranked '+(data.length===1?'player':'players');
  if(data.length)$('championshipList').replaceChildren(...data.map((d,i)=>row(i+1,d)));
  else listMessage('No records yet. Play a new match to get on the board.');
 },()=>{
  if(mark!==boardVersion)return;
  $('championshipStatus').textContent='Standings are unavailable.';listMessage('Check your connection and try Refresh.');
 });
}
async function watchSeason(){
 if(!configured()||stopSeason)return;
 const {db,dbMod}=await connect();
 if(stopSeason)return;
 stopSeason=dbMod.onSnapshot(dbMod.doc(db,'championship','current'),{includeMetadataChanges:true},snap=>{
  if(snap.metadata.fromCache)return;
  const before=active?.id;const data=snap.data();
  active=validSeason(data)?data:null;
  if(!active){++boardVersion;stopBoard?.();stopBoard=null;$('championshipStatus').textContent='No online season is open yet.';listMessage('Local timer history is unchanged.');return;}
  if(active.id!==before||!stopBoard)watchBoard();
  flush().catch(()=>{});
 },()=>{
  active=null;stopSeason?.();stopSeason=null;++boardVersion;stopBoard?.();stopBoard=null;
  $('championshipStatus').textContent='The online season could not be reached.';listMessage('Try Refresh later.');
 });
}
function submit(metric,entry){
 if(!opt||!active||!validAlias(opt.alias))return;
 if(!['match','rally'].includes(metric)||!['easy','normal','hard'].includes(entry.difficulty))return;
 if(!Number.isSafeInteger(entry.durationMs)||entry.durationMs<=0||entry.durationMs>3600000||
    !Number.isSafeInteger(entry.startedAt)||entry.startedAt<Math.max(active.startedAtMs,opt.since))return;
 const record={eventId:entry.id,seasonId:active.id,metric,difficulty:entry.difficulty,durationMs:entry.durationMs,alias:opt.alias,startedAt:entry.startedAt};
 const slot=record.metric+'-'+record.difficulty,sent=read(SENT_KEY,null);
 if(sent?.seasonId===record.seasonId&&!better(record.metric,record.durationMs,sent.best?.[slot]))return;
 const items=read(QUEUE_KEY,[]).filter(x=>x.seasonId===record.seasonId);
 const same=x=>x.metric===record.metric&&x.difficulty===record.difficulty;
 if(!better(record.metric,record.durationMs,items.find(same)?.durationMs))return;
 save(QUEUE_KEY,[...items.filter(x=>!same(x)),record]);
 if(navigator.onLine){if(flushing)flushAgain=true;else flush().catch(()=>{});}
}
async function flush(){
 if(flushing)return flushing;
 if(!configured()||!opt||!active||!navigator.onLine)return;
 flushing=(async()=>{
  const {db,dbMod}=await connect(),season=active;
  const pending=read(QUEUE_KEY,[]);
  if(!pending.length)return;
  const user=await identity(), completed=new Set();
  for(const entry of pending){
   if(!opt||!active||active.id!==season.id)break;
   if(entry.seasonId!==season.id||entry.startedAt<Math.max(season.startedAtMs,opt.since)){
    completed.add(entry.eventId);continue;
   }
   const ref=dbMod.doc(db,'seasons',season.id,'boards',entry.metric+'-'+entry.difficulty,'scores',user.uid);
   try{
    const wrote=await dbMod.runTransaction(db,async tx=>{
     const current=await tx.get(dbMod.doc(db,'championship','current'));
     if(current.data()?.id!==entry.seasonId||!opt||entry.startedAt<opt.since)return;
     const prev=await tx.get(ref);
     if(!better(entry.metric,entry.durationMs,prev.data()?.durationMs))return prev.data()?.durationMs;
     tx.set(ref,{alias:entry.alias,durationMs:entry.durationMs,matchStartedAtMs:entry.startedAt,updatedAt:dbMod.serverTimestamp()});
     return entry.durationMs;
    });
    if(wrote&&opt&&active?.id===entry.seasonId){
     const sent=read(SENT_KEY,null),best=sent?.seasonId===entry.seasonId?sent.best:{};
     save(SENT_KEY,{seasonId:entry.seasonId,best:{...best,[entry.metric+'-'+entry.difficulty]:wrote}});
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
 try{if(active)watchBoard();else listMessage('Connecting to the online board…');await watchSeason();await flush();}
 catch(e){$('championshipStatus').textContent='Unable to connect. Try Refresh later.';}
}
function open(){$('championshipPanel').hidden=false;preferences();refresh();$('championshipClose').focus();}
function close(){++boardVersion;stopBoard?.();stopBoard=null;$('championshipPanel').hidden=true;}
async function share(){
 const url=new URL(location.href);url.hash='';url.search='';
 try{
  if(navigator.share)await navigator.share({title:'Rico Volley Championship',url:url.href});
  else{await navigator.clipboard.writeText(url.href);$('championshipConsentStatus').textContent='Game link copied.';}
 }catch{}
}
async function join(){
 const status=$('championshipConsentStatus');
 const alias=clean($('championshipAlias').value);
 if(!validAlias(alias)){status.textContent='Use 1–18 letters, numbers, spaces, underscores or hyphens. Start with a letter or number.';return;}
 if(!configured()||!active||!navigator.onLine){status.textContent='Wait until the live season is open before joining.';return;}
 try{
  await identity();
  opt={alias,since:opt?.since??Date.now()};save(OPT_KEY,opt);preferences();
  status.textContent='Only eligible games started after joining can be shared. Earlier entries keep their original nickname.';
 }catch{status.textContent='Could not join. Check your connection and try again.';}
}
window.RicoLeaderboard={submit,open,refresh};
window.addEventListener('online',()=>{if(!$('championshipPanel')?.hidden||opt)refresh()});
window.addEventListener('offline',()=>{if(!$('championshipPanel')?.hidden)refresh()});
document.addEventListener('DOMContentLoaded',()=>{
 $('championshipClose').onclick=close;$('championshipRefresh').onclick=refresh;$('championshipShare').onclick=share;
 $('championshipJoin').onclick=join;
 $('championshipLeave').onclick=()=>{opt=null;save(OPT_KEY,null);save(QUEUE_KEY,[]);preferences();
  $('championshipConsentStatus').textContent='Sharing paused. Scores already published stay on the board.';};
 $('championshipMetric').onchange=refresh;$('championshipDifficulty').onchange=refresh;
 $('championshipPanel').addEventListener('pointerdown',event=>{if(event.target===$('championshipPanel'))close()});
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!$('championshipPanel').hidden)close()});
 if(configured()&&opt)watchSeason().catch(()=>{});
});
})();
