const E=require('../pq-06/encoding.cjs'),{e,hash}=E;
function revoke(env,s){const payload=hash(['bytes32','uint256'],[e.id('Phil.PQ.SpendRevokePayload.v1'),BigInt(s.nonce)+1n]);
 const types=['bytes32','uint256','address','bytes32','uint256','uint8','uint256','uint64','uint64','uint8','bytes32'],values=[e.id('Phil.PQ.SpendRevokeEnvelope.v1'),env.chain,env.account,E.config(env.profile,env.keys),s.epoch,2,s.nonce,s.validAfter,s.validUntil,2,payload];return {types,values,encoded:E.abi.encode(types,values),digest:hash(types,values)};}
module.exports={...E,revoke,revokeContext:'Phil.PQ.SpendRevoke.v1'};
