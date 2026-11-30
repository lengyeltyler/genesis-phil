const e=require('ethers');
const crypto=require('node:crypto');
const abi=e.AbiCoder.defaultAbiCoder();
const hash=(types,args)=>e.keccak256(abi.encode(types,args));
function routes(net) {
  const {nft,send}=net,provider=nft.runner;
  const pend=new Map(),challenges=new Map();
  const now=()=>Date.now();
  const identifier=()=>e.hexlify(crypto.randomBytes(32));
  const scope='eip155:11155111/'+nft.target+'/';
  function reap(map){for(const [k,v] of map)if(v.expires<=now())map.delete(k);}
  async function route(body) {
    reap(pend);reap(challenges);
    const target=body.target?e.getAddress(body.target):null;
    const account=await net.account(target);
    const session=scope+(target||'new');
    const token=target?BigInt(target):0n;
    const state=async()=>({portable:true,chain:11155111,collection:nft.target,v1:nft.target,
      scope,session,account:account?.target||null,token:String(token),epoch:account?String(await account.epoch()):'0',
      nonce:account?String(await account.nonce()):'0',daily:account?await account.dailyKey():null,recovery:account?await account.recoveryKey():null});
    if(body.action==='status')return state();
    if(body.action==='preview')return {target:await net.predict(body.daily,body.recovery)};
    const block=await provider.getBlock('latest'),deadline=block.timestamp+1800;
    if(body.action==='rotate-plan'){
      if(!account)throw Error('Account required');
      const next=await net.publish(body.daily),codeHash=e.keccak256(await provider.getCode(next));
      const digest=await account.actionDigest(1,hash(['address','bytes32'],[next,codeHash]),deadline);
      const id=identifier();pend.set(id,{rotate:true,next,target,deadline,expires:now()+1800000});
      return {id,next,codeHash,digest,deadline,state:await state()};
    }
    if(body.action==='rotate-submit'){
      const plan=pend.get(body.id);
      if(!account || !plan?.rotate || plan.target!==target)throw Error('Prepare rotation again');
      if(await account.dailyKey()!==plan.next){
        await send(await account.replaceDaily.populateTransaction(false,plan.next,plan.deadline,body.old,body.accept),'rotate daily sign-in key');
      }
      pend.delete(body.id);return state();
    }
    if(body.action==='prepare'){
      const initial=body.kind==='setup';
      if(!target || (!initial && body.kind!=='restore') || initial===Boolean(account))throw Error('Refresh the account before continuing');
      if(initial && await net.predict(body.daily,body.recovery)!==target)throw Error('Enrollment address differs from backup');
      const reuse=body.reuseOnly===true;
      const {address:daily,codeHash:dailyHash}=await net.preparedKey(body.daily,reuse);
      const {address:recovery,codeHash:recoveryHash}=await net.preparedKey(body.recovery,reuse);
      if(reuse && (await account.enrolled(dailyHash)||await account.enrolled(recoveryHash)))throw Error('This key was already active. Choose the unactivated replacement backup.');
      if(daily===recovery)throw Error('Use independent keys');
      const digest=initial?hash(['string','uint256','address','address','address','address'],
        ['Phil/Sprint4/Enroll',11155111,nft.target,target,daily,recovery]):
        await account.actionDigest(4,hash(['address','bytes32','address','bytes32'],[daily,dailyHash,recovery,recoveryHash]),deadline);
      const id=identifier(),p={id,initial,target,daily,recovery,dailyHash,recoveryHash,digest,deadline,expires:now()+1800000};
      pend.set(id,p);return {...p,state:await state()};
    }
    if(body.action==='commit'){
      const p=pend.get(body.id);
      if(!p || p.rotate || p.target!==target)throw Error('Read chain state before preparing a new operation');
      // An ambiguous response can be reconciled by querying the two on-chain roles.
      if(!account || await account.dailyKey()!==p.daily || await account.recoveryKey()!==p.recovery){
        const tx=p.initial?await nft.enroll.populateTransaction(p.daily,p.recovery,body.d,body.r):
          await account.recoverPair.populateTransaction(p.daily,p.recovery,p.deadline,body.old,body.d,body.r);
        await send(tx,p.initial?'enroll Phil test identity':'replace daily and recovery keys');
      }
      pend.delete(body.id);return route({action:'status',target});
    }
    if(!account)throw Error('Unrecognized account at this collection');
    if(body.action==='challenge'){
      const purpose=body.purpose,challenge=identifier();
      if(!['transfer','login','backup'].includes(purpose))throw Error('Unknown action');
      const digest=purpose==='transfer'?await account.actionDigest(0,hash(['uint256','address'],[token,nft.target]),deadline):
        purpose==='login'?await account.loginDigest(challenge):await account.recoveryDigest(challenge);
      challenges.set(challenge,{target,purpose,deadline,expires:now()+120000});
      return {challenge,digest,deadline,state:await state()};
    }
    if(body.action==='prove'){
      const c=challenges.get(body.challenge);challenges.delete(body.challenge);
      if(!c || c.target!==target)throw Error('Request a fresh challenge');
      if(c.purpose!=='transfer')return {ok:await account[c.purpose==='login'?'validLogin':'validRecovery'](body.challenge,body.sig)};
      const args=[token,nft.target,c.deadline,body.sig];
      try{await account.transfer.staticCall(...args);}catch(err){if(e.isError(err,'CALL_EXCEPTION'))return {ok:false};throw err;}
      const receipt=await send(await account.transfer.populateTransaction(...args),'transfer and return test Phil');
      const moves=receipt.logs.filter(l=>l.address.toLowerCase()===nft.target.toLowerCase()).map(l=>nft.interface.parseLog(l)?.args);
      if(moves.length!==2 || moves[0].from!==target || moves[0].to!==nft.target || moves[1].from!==nft.target ||
         moves[1].to!==target || moves.some(m=>m.tokenId!==token) || await nft.ownerOf(token)!==target) throw Error('Transfer receipt differs');
      return {ok:true};
    }
    throw Error('Unknown request');
  }
  return route;
}
module.exports={routes};
