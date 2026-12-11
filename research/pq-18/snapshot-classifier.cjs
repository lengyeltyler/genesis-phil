'use strict';
// Read-only diagnostics. Revision ordering is not proof of ancestry or export authority.
const assert=require('node:assert/strict'),S=require('./sealed-journal-store.cjs');
function classify({snapshot,current,password,scope,storeId}){
 const result=state=>Object.freeze({state,executable:false});
 try{
  const head=S.decode(current,password,scope,storeId);
  if(snapshot===null)return result('missing');
  const saved=S.decode(snapshot,password,scope,storeId);
  for(const key of ['binding','raw','hash','data','method','request','digest'])assert.deepEqual(saved.journal[key],head.journal[key]);
  if(saved.revision<head.revision)return result('export_pending');
  if(saved.revision>head.revision)return result('snapshot_ahead');
  assert.deepEqual(snapshot,current);
  return result('current');
 }catch{return result('foreign_or_invalid');}
}
module.exports=Object.freeze({classify});
