'use strict';
// Existing envelope encodings copied from PQ-05/06/09, resolving dependencies relative to this file.
const req=require('node:module').createRequire(require('node:path').join(__dirname,'../pq-01/package.json')),e=req('ethers');
const abi=e.AbiCoder.defaultAbiCoder(),hash=(t,v)=>e.keccak256(abi.encode(t,v));
const config=(p,keys)=>hash(['bytes32','bytes32','bytes32[3]'],[e.id('Phil.PQ.Configuration.v1'),p,keys]);
const E={e,abi,hash,config};
function transfer(env,s){const payload=hash(['bytes32','address','bytes32','address','uint256','address','uint256','uint32','uint32'],[e.id('Phil.PQ.TransferPayload.v1'),s.asset,s.asset===e.ZeroAddress?e.ZeroHash:env.tokenCodehash,s.recipient,s.amount,s.feeRecipient,s.fee,s.assetGas,s.feeGas]);
 const types=['bytes32','uint256','address','bytes32','uint256','uint8','uint256','uint64','uint64','uint8','bytes32'],values=[e.id('Phil.PQ.TransferEnvelope.v1'),env.chain,env.account,E.config(env.profile,env.keys),s.epoch,2,s.nonce,s.validAfter,s.validUntil,1,payload];
 return {types,values,encoded:E.abi.encode(types,values),digest:hash(types,values)};}
function revoke(env,s){const payload=hash(['bytes32','uint256'],[e.id('Phil.PQ.SpendRevokePayload.v1'),BigInt(s.nonce)+1n]);
 const types=['bytes32','uint256','address','bytes32','uint256','uint8','uint256','uint64','uint64','uint8','bytes32'],values=[e.id('Phil.PQ.SpendRevokeEnvelope.v1'),env.chain,env.account,E.config(env.profile,env.keys),s.epoch,2,s.nonce,s.validAfter,s.validUntil,2,payload];return {types,values,encoded:E.abi.encode(types,values),digest:hash(types,values)};}
module.exports={e,abi,hash,config,transfer,revoke,spendContext:'Phil.PQ.Transfer.v1'};
