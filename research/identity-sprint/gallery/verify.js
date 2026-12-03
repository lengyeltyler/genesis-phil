// The gallery verifies challenges and maintains sessions in its own D1 database.
import {hexlify,isHexString,keccak256} from 'ethers';
import challengeHash from '../signin/challenge.cjs';
import settings from '../hosted/settings.cjs';
const {account,collection}=settings;
const random=()=>hexlify(crypto.getRandomValues(new Uint8Array(32)));
export default async function galleryRequest({path,body,origin,db,snapshot,cookie,setCookie,json,reject}){
  const now=Date.now();
  const query=(sql,...values)=>db.prepare(sql).bind(...values);
  const denied=()=>reject(401,'Sign in to the gallery with the current Phil key.');
  const challenge=(nonce,epoch,expires)=>({version:1,chain:11155111,collection,account,origin,nonce,epoch,expires});
  if(path==='/challenge'){
    const {epoch}=await snapshot();
    const c=challenge(random(),epoch,now+120000),binding=random();
    await db.batch([query('DELETE FROM requests WHERE expires<=?',now),query('DELETE FROM visits WHERE expires<=?',now),
      query('INSERT INTO requests VALUES(?,?,?,?)',c.nonce,keccak256(binding),epoch,c.expires)]);
    setCookie('gallery_request',binding,120);
    return json(c);
  }
  if(path==='/verify'){
    const binding=cookie('gallery_request');
    if(!isHexString(binding,32)||!isHexString(body.nonce,32)||!isHexString(body.signature,2420))denied();
    const entry=await query('DELETE FROM requests WHERE nonce=? AND browser=? AND expires>? RETURNING epoch,expires',
      body.nonce,keccak256(binding),now).first();
    if(!entry)denied();
    const chain=await snapshot();
    if(chain.epoch!==entry.epoch)denied();
    const digest=challengeHash(challenge(body.nonce,entry.epoch,entry.expires));
    if(!await chain.read(account,'validLogin',digest,body.signature)||Date.now()>=entry.expires)denied();
    const token=random();
    await query('INSERT INTO visits VALUES(?,?,?,?)',keccak256(token),account,entry.epoch,Date.now()+1800000).run();
    setCookie('gallery_visit',token,1800);
    return json({ok:true});
  }
  if(!['/save','/profile','/holder'].includes(path))reject(404,'Unknown gallery request.');
  const token=cookie('gallery_visit');
  if(!isHexString(token,32))denied();
  const visit=await query('SELECT account,epoch,expires FROM visits WHERE session_hash=? AND expires>?',keccak256(token),now).first();
  if(!visit||visit.account!==account)denied();
  const chain=await snapshot();
  if(chain.epoch!==visit.epoch||Date.now()>=visit.expires)denied();
  if(path==='/save'){
    if(typeof body.name!=='string'||!body.name.trim()||body.name.length>64)reject(400,'Enter a gallery name of 1–64 characters.');
    await query('INSERT INTO gallery_profiles VALUES(?,?) ON CONFLICT(account) DO UPDATE SET name=excluded.name',account,body.name.trim()).run();
  }
  const profile=await query('SELECT name FROM gallery_profiles WHERE account=?',account).first();
  const result={account,epoch:chain.epoch,name:profile?.name||''};
  if(path==='/holder')result.holder=await chain.read(collection,'ownerOf',BigInt(account))===account;
  return json(result);
}
