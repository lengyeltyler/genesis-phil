// Each site owns its single-use challenges. The only source of key authority is
// the account at the selected Ethereum block, including after a verifier restart.
const e = require('ethers');
const abi = e.AbiCoder.defaultAbiCoder();
function createLogin(account, nft, origin, now = Date.now) {
  const pending = new Map();
  async function issue(token = null) {
    const expires = now()+60000;
    for (const [id,item] of pending) if(item.expires<=now()) pending.delete(id);
    const id=e.hexlify(e.randomBytes(32));
    const challenge=e.keccak256(abi.encode(['string','bytes32','uint256','bool','uint256'],
      [origin,id,expires,token!==null,token??0n]));
    const digest=await account.loginDigest(challenge);
    pending.set(id,{expires,challenge,token});
    return {id,digest};
  }
  async function verify(id,signature) {
    const item=pending.get(id);
    pending.delete(id);
    if(!item || item.expires<=now()) return false;
    const provider=account.runner.provider;
    const blockTag=await provider.getBlockNumber();
    const valid=await account.validLogin(item.challenge,signature,{blockTag});
    if(!valid || now()>=item.expires) return false;
    if(item.token===null) return true;
    return await nft.ownerOf(item.token,{blockTag})===await account.getAddress() && now()<item.expires;
  }
  return {issue,verify};
}
module.exports={createLogin};
