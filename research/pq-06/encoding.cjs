const E=require('../pq-05/encoding.cjs'),{e,hash}=E;
function transfer(env,s){const payload=hash(['bytes32','address','bytes32','address','uint256','address','uint256','uint32','uint32'],[e.id('Phil.PQ.TransferPayload.v1'),s.asset,s.asset===e.ZeroAddress?e.ZeroHash:env.tokenCodehash,s.recipient,s.amount,s.feeRecipient,s.fee,s.assetGas,s.feeGas]);
 const types=['bytes32','uint256','address','bytes32','uint256','uint8','uint256','uint64','uint64','uint8','bytes32'],values=[e.id('Phil.PQ.TransferEnvelope.v1'),env.chain,env.account,E.config(env.profile,env.keys),s.epoch,2,s.nonce,s.validAfter,s.validUntil,1,payload];
 return {types,values,encoded:E.abi.encode(types,values),digest:hash(types,values)};}
module.exports={...E,transfer,spendContext:'Phil.PQ.Transfer.v1'};
