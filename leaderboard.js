(()=>{'use strict';
const QUEUE_KEY='rico-volley-championship-queue-v1';
const LOCAL_BEST_KEY='rico-volley-championship-bests-v1';
const SDK='https://www.gstatic.com/firebasejs/11.6.1/';
const configured=()=>Boolean(window.RICO_FIREBASE_CONFIG?.projectId);
const $=id=>document.getElementById(id);
let api=null,season={id:'season-1',name:'Season 1'};
const safeJson=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key)||'null')||fallback}catch{return fallback}};
const save=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value))}catch{}};
const keyFor=(metric,difficulty)=>metric+':'+difficulty;
const better=(metric,next,current)=>!current||(metric==='match'?next<current:next>current);
const time=value=>{const seconds=Math.floor(Math.max(0,value)/1000);return String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0')};
const cleanName=value=>String(value||'PLAYER').trim().replace(/\s+/g,' ').slice(0,18)||'PLAYER';

async function connect(){
 if(api||!configured())return api;
 const [appMod,authMod,storeMod,functionsMod]=await Promise.all([
  import(SDK+'firebase-app.js'),import(SDK+'firebase-auth.js'),
  import(SDK+'firebase-firestore.js'),import(SDK+'firebase-functions.js')
 ]);
 const app=appMod.initializeApp(window.RICO_FIREBASE_CONFIG);
 const auth=authMod.getAuth(app),db=storeMod.getFirestore(app),functions=functionsMod.getFunctions(app);
 await authMod.signInAnonymously(auth);
 api={auth,db,functions,authMod,storeMod,functionsMod};
 return api;
}
function localBest(metric,difficulty){return safeJson(LOCAL_BEST_KEY,{})[keyFor(metric,difficulty)]||null}
function rememberBest(metric,entry){
 const all=safeJson(LOCAL_BEST_KEY,{}),key=keyFor(metric,entry.difficulty),old=all[key];
 if(!old||better(metric,entry.durationMs,old.durationMs)){
  all[key]={durationMs:entry.durationMs,playerName:cleanName(entry.playerName),at:entry.at};save(LOCAL_BEST_KEY,all);
 }
}
function queue(metric,entry){
 const items=safeJson(QUEUE_KEY,[]),record={eventId:entry.id,metric,difficulty:entry.difficulty,durationMs:entry.durationMs,playerName:cleanName(entry.playerName),score:metric==='match'?entry.redScore+'-'+entry.blueScore:'Point '+entry.number,playedAt:entry.at};
 if(!items.some(item=>item.eventId===record.eventId))items.push(record);
 save(QUEUE_KEY,items.slice(-250));rememberBest(metric,entry);
 if(configured()&&navigator.onLine)flush().catch(()=>{});
}
async function currentSeason(){
 const {db,storeMod}=await connect();
 const snap=await storeMod.getDoc(storeMod.doc(db,'championship','current'));
 if(snap.exists())season=snap.data();
 return season;
}
async function upload(record){
 const {auth,db,storeMod}=await connect(),uid=auth.currentUser.uid;
 const ref=storeMod.doc(db,'seasons',season.id,'scores',uid+'_'+record.metric+'_'+record.difficulty);
 await storeMod.runTransaction(db,async tx=>{
  const old=await tx.get(ref),data=old.data();
  if(data&&!better(record.metric,record.durationMs,data.durationMs))return;
  tx.set(ref,{uid,metric:record.metric,difficulty:record.difficulty,durationMs:record.durationMs,
   playerName:record.playerName,score:record.score,playedAt:record.playedAt,
   updatedAt:storeMod.serverTimestamp()});
 });
}
async function flush(){
 if(!configured()||!navigator.onLine)return;
 await currentSeason();
 const pending=safeJson(QUEUE_KEY,[]),remaining=[];
 for(const record of pending){try{await upload(record)}catch{remaining.push(record)}}
 save(QUEUE_KEY,remaining);
}
function row(rank,data){
 const el=document.createElement('div');el.className='championship-row';el.setAttribute('role','listitem');
 const place=document.createElement('span');place.textContent=rank<=3?['🥇','🥈','🥉'][rank-1]:String(rank);
 const name=document.createElement('strong');name.textContent=data.playerName;
 const duration=document.createElement('time');duration.textContent=time(data.durationMs);
 el.append(place,name,duration);return el;
}
async function refresh(){
 const metric=$('championshipMetric').value,difficulty=$('championshipDifficulty').value,list=$('championshipList');
 list.replaceChildren();
 const best=localBest(metric,difficulty);
 $('championshipPersonal').textContent='Personal best: '+(best?time(best.durationMs)+' • '+best.playerName:'—');
 if(!configured()){
  $('championshipStatus').textContent='Season 1 is ready on this device. Online sync awaits Firebase setup.';
  const empty=document.createElement('p');empty.className='history-empty';empty.textContent='Online Top 10 will appear here after Firebase is connected.';list.append(empty);return;
 }
 $('championshipStatus').textContent='Syncing records…';
 try{
  await flush();await currentSeason();
  const {auth,db,storeMod}=await connect(),direction=metric==='match'?'asc':'desc';
  const q=storeMod.query(storeMod.collection(db,'seasons',season.id,'scores'),storeMod.where('metric','==',metric),storeMod.where('difficulty','==',difficulty),storeMod.orderBy('durationMs',direction),storeMod.limit(10));
  const snap=await storeMod.getDocs(q),docs=snap.docs.map(doc=>doc.data());
  docs.forEach((data,index)=>list.append(row(index+1,data)));
  if(!docs.length){const empty=document.createElement('p');empty.className='history-empty';empty.textContent='No records yet — be the first champion.';list.append(empty)}
  const mine=docs.find(data=>data.uid===auth.currentUser.uid);
  if(mine)$('championshipPersonal').textContent='Personal best: '+time(mine.durationMs)+' • #'+(docs.indexOf(mine)+1)+' in Top 10';
  $('championshipStatus').textContent=(season.name||'Current season')+' • '+docs.length+' ranked player'+(docs.length===1?'':'s');
 }catch(error){
  $('championshipStatus').textContent='Offline — saved records will sync automatically.';
  const empty=document.createElement('p');empty.className='history-empty';empty.textContent='The online standings are temporarily unavailable.';list.append(empty);
 }
}
function open(){
 $('championshipPanel').hidden=false;refresh();$('championshipClose').focus();
}
function close(){$('championshipPanel').hidden=true}
async function share(){
 const metric=$('championshipMetric').value==='match'?'Fastest winning match':'Longest rally';
 const difficulty=$('championshipDifficulty').selectedOptions[0].textContent;
 const text='🏆 Rico Volley Championship — '+metric+' ('+difficulty+')\n'+location.href;
 try{if(navigator.share)await navigator.share({title:'Rico Volley Championship',text,url:location.href});else await navigator.clipboard.writeText(text)}catch{}
}
async function admin(){
 if(!configured()){alert('Firebase must be connected before administrator sign-in is available. See FIREBASE_SETUP.md.');return}
 try{
  const {auth,authMod,functions,functionsMod}=await connect();
  if(auth.currentUser?.isAnonymous)await authMod.signInWithPopup(auth,new authMod.GoogleAuthProvider());
  const token=await auth.currentUser.getIdTokenResult(true);
  if(token.claims.admin!==true){alert('This Google account is not an authorized championship administrator.');return}
  const choice=prompt('Type MATCH, RALLY, or ALL to archive the current season and start a new one.');
  if(!choice)return;
  const category=choice.trim().toLowerCase();if(!['match','rally','all'].includes(category)){alert('Reset cancelled: invalid category.');return}
  if(!confirm('Archive the current standings and start a new season? Local player history will remain untouched.'))return;
  const call=functionsMod.httpsCallable(functions,'resetChampionshipSeason');await call({category});await refresh();
 }catch(error){alert('Administrator action failed. No standings were changed.')}
}
window.RicoLeaderboard={submit:queue,open,refresh};
window.addEventListener('online',()=>flush().then(()=>{if(!$('championshipPanel')?.hidden)refresh()}).catch(()=>{}));
document.addEventListener('DOMContentLoaded',()=>{
 $('championshipClose').onclick=close;$('championshipRefresh').onclick=refresh;$('championshipShare').onclick=share;$('championshipAdmin').onclick=admin;
 $('championshipMetric').onchange=refresh;$('championshipDifficulty').onchange=refresh;
 $('championshipPanel').addEventListener('pointerdown',event=>{if(event.target===$('championshipPanel'))close()});
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!$('championshipPanel').hidden)close()});
 if(configured())flush().catch(()=>{});
});
})();

