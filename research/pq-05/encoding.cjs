const path=require('node:path'),req=require('node:module').createRequire(path.resolve('package.json')),e=req('ethers');
const abi=e.AbiCoder.defaultAbiCoder(),hash=(t,v)=>e.keccak256(abi.encode(t,v)),id=e.id,Z=e.ZeroHash;
const domain=id('Phil.PQ.ControlEnvelope.v2'),pd=id('Phil.PQ.VerifierProfile.v1'),algorithm=id('FIPS205.SLH-DSA-SHA2-128s.pure');
const profile=(address,codehash)=>hash(['bytes32','bytes32','address','bytes32'],[pd,algorithm,address,codehash]);
const config=(p,keys)=>hash(['bytes32','bytes32','bytes32[3]'],[id('Phil.PQ.Configuration.v1'),p,keys]);
const types=['bytes32','uint256','address','bytes32','uint256','uint8','uint256','uint64','uint64','uint8','bytes32'];
function message(env,h,action,payload){const values=[domain,env.chain,env.account,config(env.profile,env.keys),h.epoch,1,h.nonce,h.validAfter,h.validUntil,action,payload];return {types,values,encoded:abi.encode(types,values),digest:hash(types,values)};}
function change(env,h,next){return message(env,h,h.previous===Z?1:2,hash(['bytes32','bytes32','bytes32','uint64','uint256'],[id('Phil.PQ.ChangePayload.v1'),config(env.profile,next),h.previous,172800,BigInt(h.epoch)+1n]));}
function cancel(env,h){return message(env,h,3,hash(['bytes32','bytes32'],[id('Phil.PQ.CancelPayload.v1'),h.previous]));}
const invalidate=(env,h)=>message(env,h,4,hash(['bytes32','bytes32','uint256'],[id('Phil.PQ.InvalidatePayload.v2'),h.previous,BigInt(h.nonce)+1n]));
const possession=(digest,slot)=>hash(['bytes32','bytes32','uint8'],[id('Phil.PQ.Possession.v2'),digest,slot]);
const mock=(pk,digest,ctx)=>hash(['bytes32','bytes32','bytes32'],[pk,digest,e.keccak256(e.toUtf8Bytes(ctx))]);
module.exports={e,abi,hash,profile,config,message,change,cancel,invalidate,possession,mock,Z,controlContext:'Phil.PQ.Control.v2',popContext:'Phil.PQ.Possession.v2'};
