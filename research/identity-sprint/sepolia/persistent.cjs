const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const e=require('ethers');
const {compile}=require('../custody/build.cjs');
const {proxy,runtime,CHAIN}=require('./network.cjs');
const salt=e.id('Phil/Sepolia/Recovery/4');
const abi=e.AbiCoder.defaultAbiCoder();
function dataInit(raw) {
  const length=e.toBeHex(e.dataLength(raw),2);
  return e.concat(['0x61',length,'0x61000f60003961',length,'0x6000f3',raw]);
}
async function persistent(provider,send,initialize=false,records=[]) {
  if(BigInt(await provider.send('eth_chainId',[]))!==CHAIN || (await provider.getCode(proxy)).toLowerCase()!==runtime) throw Error('Unexpected network or deployment proxy');
  const upstream=path.resolve(process.env.PHIL_VERIFIER_SRC);
  const arts=compile({'SepoliaPhil.sol':{content:fs.readFileSync(path.join(__dirname,'SepoliaPhil.sol'),'utf8')}});
  function creation(name,types,args) {
    const c=arts[name+'.sol'][name];
    return e.concat(['0x'+c.evm.bytecode.object,abi.encode(types,args)]);
  }
  function addr(init) {return e.getCreate2Address(proxy,salt,e.keccak256(init));}
  async function ensure(init,label,expectedCode) {
    const address=addr(init);
    const data=e.concat([salt,init]);
    const evidence=records.find(r=>r.deployed===address || (!r.deployed && r.operation===label && label!=='prepared public key'));
    const {readMinedCode,verifyReceipt}=require('./deployment-readback.cjs');
    let actual;
    if(evidence){
      const verified=await verifyReceipt(provider,evidence.hash,data);
      if(verified.address!==address)throw Error(label+' address mismatch');
      actual=verified.code;
      console.log('Reusing',label,address,'from block',verified.block);
    } else {
      actual=await provider.getCode(address);
      if(actual==='0x'){
        const receipt=await send({to:proxy,data},label,address);
        actual=await readMinedCode(provider,address,receipt.blockNumber,receipt.hash);
      }
    }
    if(expectedCode && actual!==expectedCode)throw Error(label+' runtime mismatch at '+address);
    return address;
  }
  const helper='0x'+fs.readFileSync(path.join(upstream,'helpers/f1600_170.hex'),'utf8').trim().replace(/^0x/,'');
  const helperInit=dataInit(helper);
  const verifierInit=creation('MLDSA44Verifier',['address'],[addr(helperInit)]);
  const stationInit=creation('SepoliaPhil',['address'],[addr(verifierInit)]);
  if(initialize){
    await ensure(helperInit,'shared SHAKE helper',helper);
    await ensure(verifierInit,'ML-DSA-44 verifier');
    await ensure(stationInit,'Phil Sepolia test collection');
  }
  const nft=new e.Contract(addr(stationInit),arts['SepoliaPhil.sol'].SepoliaPhil.abi,provider);
  // The provider may route 'latest' to a backend behind the mined deployment.
  // Initialization already checked the station at its receipt block. Wait for
  // its public getter to converge before opening the relay.
  let bound=false;
  for(let i=0;i<8;i++){
    try{const v=await nft.verifier();if(v!==addr(verifierInit))throw Error('Verifier mismatch');bound=true;break;}
    catch(err){if(err.message==='Verifier mismatch' || i===7)throw err;await new Promise(r=>setTimeout(r,1500));}
  }
  if(!bound)throw Error('Collection readback unavailable');
  const contract=a=>new e.Contract(a,arts['PhilCustody.sol'].PhilCustody.abi,provider);
  function prepare(raw) {
    if(!e.isHexString(raw,1312))throw Error('Invalid ML-DSA-44 key');
    const hex=execFileSync('python3',[path.join(upstream,'prepare/prepare.py')],{input:raw.slice(2),encoding:'utf8'}).trim().replace(/^0x/,'');
    if(hex.length!==41090)throw Error('Invalid prepared key');
    return '0x'+hex;
  }
  const keyAddress=raw=>addr(dataInit(prepare(raw)));
  async function publish(raw) {const code=prepare(raw);return ensure(dataInit(code),'prepared public key',code);}
  async function preparedKey(raw,reuseOnly){
    const code=prepare(raw),address=addr(dataInit(code));
    if(reuseOnly){
      if(await provider.getCode(address)!==code)throw Error('Saved replacement public key is missing at its expected address. Check the selected file.');
    }else{
      await ensure(dataInit(code),'prepared public key',code);
    }
    return {address,codeHash:e.keccak256(code)};
  }
  return {nft,contract,send,keyAddress,publish,preparedKey,
    predict:(d,r)=>nft.predict(keyAddress(d),keyAddress(r)),
    account:async a=>a && await nft.ownerOf(BigInt(a))!==e.ZeroAddress?contract(a):null};
}
module.exports={persistent};
