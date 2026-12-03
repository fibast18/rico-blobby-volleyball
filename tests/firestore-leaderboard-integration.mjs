import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import * as f from 'firebase/firestore';
const host='127.0.0.1',port=Number(process.env.VOLLEY_EMULATOR_PORT??8915);
const env=await initializeTestEnvironment({projectId:'demo-rico-volley',firestore:{host,port,rules:readFileSync(new URL('../firestore.rules',import.meta.url),'utf8')}});
const ownerDate=Date.now()-300000,gameStart=ownerDate+1000;
const config=(db,startedAtMs)=>f.setDoc(f.doc(db,'leaderboard/config'),{id:'all-time-v1',startedAtMs});
const player=env.authenticatedContext('player-one',{firebase:{sign_in_provider:'anonymous'}}).firestore();
const viewer=env.unauthenticatedContext().firestore();
const board=(db,league='all-time-v1',name='match-normal')=>f.collection(db,'leaderboards',league,'categories',name,'scores');
const score=(db,league,uid='player-one',name='match-normal')=>f.doc(board(db,league,name),uid);
const data=(durationMs,start=gameStart)=>({alias:'Demo Player',durationMs,matchStartedAtMs:start,updatedAt:f.serverTimestamp()});
const query=(db,s='all-time-v1')=>f.query(board(db,s),f.orderBy('durationMs','asc'),f.limit(10));
try{
 await env.withSecurityRulesDisabled(async c=>{
  const db=c.firestore();
  await f.setDoc(f.doc(db,'seasons/season-1/scores/old-phone-copy'),{alias:'Old score',durationMs:7000});
  await config(db,ownerDate);
 });
 assert.equal((await f.getDocsFromServer(query(viewer))).size,0);
 await assertFails(f.getDocFromServer(f.doc(viewer,'seasons/season-1/scores/old-phone-copy')));
 await assertSucceeds(f.getDocFromServer(f.doc(viewer,'leaderboard/config')));
 await assertFails(f.setDoc(score(viewer,'all-time-v1'),data(12000)));
 await assertFails(f.setDoc(score(player,'all-time-v1','another-player'),data(12000)));
 await assertFails(f.setDoc(score(player,'all-time-v1','player-one','fake-board'),data(12000)));
 await assertFails(f.setDoc(score(player,'all-time-v1'),data(12000,ownerDate-1)));
 await assertFails(f.setDoc(score(player,'all-time-v1'),{...data(12000),privateField:'Never publish'}));
 const pushed=new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>{stop();reject(Error('The separate viewer session did not receive the result.'))},8000);
  const stop=f.onSnapshot(query(viewer),snapshot=>{
   if(snapshot.docs[0]?.data().durationMs===12000){clearTimeout(timeout);stop();resolve(snapshot.docs[0].data().alias);}
  },reject);
 });
 await assertSucceeds(f.setDoc(score(player,'all-time-v1'),data(12000)));
 assert.equal(await pushed,'Demo Player');
 await assertFails(f.setDoc(score(player,'all-time-v1'),data(13000)));
 await assertSucceeds(f.setDoc(score(player,'all-time-v1'),data(11000)));
 await assertSucceeds(f.setDoc(score(player,'all-time-v1','player-one','rally-normal'),data(16000)));
 await assertFails(f.setDoc(score(player,'all-time-v1','player-one','rally-normal'),data(15000)));
 await assertSucceeds(f.setDoc(score(player,'all-time-v1','player-one','rally-normal'),data(17000)));
 await assertFails(f.getDocsFromServer(board(viewer)));
 await assertFails(config(player,gameStart+10));
 await assertFails(f.setDoc(score(player,'all-time-v2'),data(10000)));
 const tomorrow=Date.now()+86400000;
 await assertFails(f.setDoc(score(player,'all-time-v1'),data(10000,tomorrow)));
 assert.equal((await f.getDocsFromServer(query(viewer))).docs[0].data().durationMs,11000);
 await env.withSecurityRulesDisabled(async c=>{
  const old=await f.getDocFromServer(f.doc(c.firestore(),'seasons/season-1/scores/old-phone-copy'));
  assert.equal(old.data().durationMs,7000);
 });
 console.log('All-time started empty; a second session saw a new time; pre-launch scores stayed excluded and unchanged.');
}finally{await env.cleanup();}
