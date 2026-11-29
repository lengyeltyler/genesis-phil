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
async function persistent(provider,send,initialize=false) {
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
    if(await provider.getCode(address)==='0x') await send({to:proxy,data:e.concat([salt,init])},label);
    const actual=await provider.getCode(address);
    if(actual==='0x' || (expectedCode && actual!==expectedCode))throw Error(label+' deployment check failed');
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
  if(await provider.getCode(nft.target)==='0x')throw Error('Test collection has not been deployed');
  if(await nft.verifier()!==addr(verifierInit))throw Error('Verifier mismatch');
  const contract=a=>new e.Contract(a,arts['PhilCustody.sol'].PhilCustody.abi,provider);
  function prepare(raw) {
    if(!e.isHexString(raw,1312))throw Error('Invalid ML-DSA-44 key');
    const hex=execFileSync('python3',[path.join(upstream,'prepare/prepare.py')],{input:raw.slice(2),encoding:'utf8'}).trim().replace(/^0x/,'');
    if(hex.length!==41090)throw Error('Invalid prepared key');
    return '0x'+hex;
  }
  const keyAddress=raw=>addr(dataInit(prepare(raw)));
  async function publish(raw) {const code=prepare(raw);return ensure(dataInit(code),'prepared public key',code);}
  return {nft,contract,send,keyAddress,publish,
    predict:(d,r)=>nft.predict(keyAddress(d),keyAddress(r)),
    account:async a=>a && await nft.ownerOf(BigInt(a))!==e.ZeroAddress?contract(a):null};
}
module.exports={persistent};
