const {AbiCoder,keccak256,getAddress,isHexString}=require('ethers');
module.exports=function challengeHash(c){
  if(c.version!==1 || c.chain!==11155111 || new URL(c.origin).origin!==c.origin ||
    !isHexString(c.nonce,32) || !Number.isSafeInteger(c.expires) || !/^[1-9][0-9]*$/.test(c.epoch))
    throw Error('Invalid sign-in challenge');
  return keccak256(AbiCoder.defaultAbiCoder().encode(
    ['string','uint256','address','address','uint256','string','bytes32','uint256'],
    ['Phil independent sign-in v1',c.chain,getAddress(c.collection),getAddress(c.account),c.epoch,c.origin,c.nonce,c.expires]));
};
