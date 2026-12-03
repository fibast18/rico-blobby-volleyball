'use strict';
const {onCall,HttpsError}=require('firebase-functions/v2/https');
const {initializeApp}=require('firebase-admin/app');
const {getFirestore,FieldValue}=require('firebase-admin/firestore');
initializeApp();
exports.resetChampionshipSeason=onCall(async request=>{
 if(request.auth?.token?.admin!==true)throw new HttpsError('permission-denied','Administrator access required.');
 const category=request.data?.category;
 if(!['match','rally','all'].includes(category))throw new HttpsError('invalid-argument','Invalid reset category.');
 const db=getFirestore(),currentRef=db.doc('championship/current'),currentSnap=await currentRef.get();
 const current=currentSnap.exists?currentSnap.data():{id:'season-1',name:'Season 1',number:1};
 const scores=await db.collection(`seasons/${current.id}/scores`).get();
 const archiveId=`${current.id}-${Date.now()}`,writer=db.bulkWriter();
 for(const doc of scores.docs){
  if(category==='all'||doc.data().metric===category){
   writer.set(db.doc(`archives/${archiveId}/scores/${doc.id}`),{...doc.data(),seasonId:current.id,archivedAt:FieldValue.serverTimestamp()});
   writer.delete(doc.ref);
  }
 }
 await writer.close();
 let next=current;
 if(category==='all'){
  const number=(Number(current.number)||1)+1;
  next={id:`season-${number}`,name:`Season ${number}`,number,startedAt:FieldValue.serverTimestamp(),previousArchive:archiveId};
  await currentRef.set(next);
 }
 return {ok:true,archiveId,seasonId:next.id};
});

