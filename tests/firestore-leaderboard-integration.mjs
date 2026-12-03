import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import * as f from 'firebase/firestore';
const host='127.0.0.1',port=Number(process.env.VOLLEY_EMULATOR_PORT??8915);
const env=await initializeTestEnvironment({projectId:'demo-rico-volley',firestore:{host,port,rules:readFileSync(new URL('../firestore.rules',import.meta.url),'utf8')}});
const ownerDate=Date.now()-300000,gameStart=ownerDate+1000;
const season=(db,id,startedAtMs)=>f.setDoc(f.doc(db,'championship/current'),{id,name:id,startedAtMs});
const player=env.authenticatedContext('player-one',{firebase:{sign_in_provider:'anonymous'}}).firestore();
const viewer=env.unauthenticatedContext().firestore();
const board=(db,season='season-1',name='match-normal')=>f.collection(db,'seasons',season,'boards',name,'scores');
const score=(db,season,uid='player-one',name='match-normal')=>f.doc(board(db,season,name),uid);
const data=(durationMs,start=gameStart)=>({alias:'Demo Player',durationMs,matchStartedAtMs:start,updatedAt:f.serverTimestamp()});
const query=(db,s='season-1')=>f.query(board(db,s),f.orderBy('durationMs','asc'),f.limit(10));
try{
 await env.withSecurityRulesDisabled(c=>season(c.firestore(),'season-1',ownerDate));
 await assertSucceeds(f.getDocFromServer(f.doc(viewer,'championship/current')));
 await assertFails(f.setDoc(score(viewer,'season-1'),data(12000)));
 await assertFails(f.setDoc(score(player,'season-1','another-player'),data(12000)));
 await assertFails(f.setDoc(score(player,'season-1','player-one','fake-board'),data(12000)));
 await assertFails(f.setDoc(score(player,'season-1'),data(12000,ownerDate-1)));
 await assertFails(f.setDoc(score(player,'season-1'),{...data(12000),privateField:'Never publish'}));
 const pushed=new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>{stop();reject(Error('The separate viewer session did not receive the result.'))},8000);
  const stop=f.onSnapshot(query(viewer),snapshot=>{
   if(snapshot.docs[0]?.data().durationMs===12000){clearTimeout(timeout);stop();resolve(snapshot.docs[0].data().alias);}
  },reject);
 });
 await assertSucceeds(f.setDoc(score(player,'season-1'),data(12000)));
 assert.equal(await pushed,'Demo Player');
 await assertFails(f.setDoc(score(player,'season-1'),data(13000)));
 await assertSucceeds(f.setDoc(score(player,'season-1'),data(11000)));
 await assertSucceeds(f.setDoc(score(player,'season-1','player-one','rally-normal'),data(16000)));
 await assertFails(f.setDoc(score(player,'season-1','player-one','rally-normal'),data(15000)));
 await assertSucceeds(f.setDoc(score(player,'season-1','player-one','rally-normal'),data(17000)));
 await assertFails(f.getDocsFromServer(board(viewer)));
 await assertFails(season(player,'season-2',gameStart+10));
 const newStart=gameStart+2000;
 await env.withSecurityRulesDisabled(c=>season(c.firestore(),'season-2',newStart));
 assert.equal((await f.getDocsFromServer(query(viewer,'season-2'))).size,0);
 await assertFails(f.setDoc(score(player,'season-1'),data(10000)));
 await assertFails(f.setDoc(score(player,'season-2'),data(10000)));
 await assertSucceeds(f.setDoc(score(player,'season-2'),data(10000,newStart+1000)));
 await env.withSecurityRulesDisabled(async c=>{
  assert.equal((await f.getDocFromServer(score(c.firestore(),'season-1'))).data().durationMs,11000);
 });
 console.log('Two sessions synced; new season starts empty, rejects old scores, and keeps previous records.');
}finally{await env.cleanup();}
