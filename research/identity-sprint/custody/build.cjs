const fs = require('node:fs');
const path = require('node:path');
const solc = require('solc');
const { execFileSync } = require('node:child_process');
const e = require('ethers');
const { keyPair, keyHash } = require('../identity.cjs');
if (!process.env.PHIL_VERIFIER_SRC) throw Error('Set PHIL_VERIFIER_SRC to the pinned verifier checkout (custody/README.md).');
const upstream = path.resolve(process.env.PHIL_VERIFIER_SRC);

function compile(extra={}) {
  const sources = {...extra};
  for (const name of ['MLDSA44Verifier','IMLDSAVerifier','FastKeccak170','Decode','InvNtt','Ntt']) {
    sources[name+'.sol'] = {content: fs.readFileSync(path.join(upstream,'src',name+'.sol'),'utf8')};
  }
  sources['PhilCustody.sol'] = {content:fs.readFileSync(path.join(__dirname,'PhilCustody.sol'),'utf8')};
  const output = JSON.parse(solc.compile(JSON.stringify({language:'Solidity',sources,settings:{
    viaIR:true, optimizer:{enabled:true,runs:10000}, evmVersion:'cancun',
    outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}
  }})));
  const errors=(output.errors || []).filter(x=>x.severity==='error');
  if(errors.length) throw Error(errors.map(x=>x.formattedMessage).join('\n'));
  return output.contracts;
}

async function infrastructure(runner, collection) {
  const artifacts = compile();
  const gas = {};
  async function deploy(name,args,label=name) {
    const c=artifacts[name+'.sol'][name];
    const instance=await new e.ContractFactory(c.abi,c.evm.bytecode.object,runner).deploy(...args);
    gas[label]=String((await instance.deploymentTransaction().wait()).gasUsed);
    return instance;
  }
  async function deployData(runtime,label) {
    const bytes=e.getBytes(runtime);
    const length=e.toBeHex(bytes.length,2);
    const init=e.concat(['0x61',length,'0x61000f60003961',length,'0x6000f3',bytes]);
    const receipt=await (await runner.sendTransaction({data:init})).wait();
    gas[label]=String(receipt.gasUsed);
    const actual=await runner.provider.getCode(receipt.contractAddress);
    if(actual!==e.hexlify(bytes)) throw Error('Deployed runtime differs from locally prepared bytes');
    return receipt.contractAddress;
  }
  const helperHex=fs.readFileSync(path.join(upstream,'helpers/f1600_170.hex'),'utf8').trim();
  const helper=await deployData('0x'+helperHex.replace(/^0x/,''),'sharedHelper');
  const verifier=await deploy('MLDSA44Verifier',[helper]);
  async function publish(raw,label) {
    if (raw.length !== 1312) throw Error('Expected an ML-DSA-44 public key');
    const prepared=execFileSync('python3',[path.join(upstream,'prepare/prepare.py')],{
      input:raw.toString('hex'),encoding:'utf8'}).trim().replace(/^0x/,'');
    return deployData('0x'+prepared,label);
  }
  const createAccount=(daily,recovery)=>deploy('PhilCustody',[collection,verifier.target,daily,recovery]);
  return {publish,createAccount,verifier,gas};
}

async function build(runner,collection) {
  const {publish,createAccount,verifier,gas}=await infrastructure(runner,collection);
  async function generate(label) {
    const pair=keyPair();
    keyHash(pair.publicKey);
    const blob=await publish(pair.publicKey.subarray(-1312),label);
    return {blob,sign:digest=>pair.sign(e.getBytes(digest))};
  }
  const daily=await generate('initialDailyBlob'), recovery=await generate('offlineRecoveryBlob');
  const account=await createAccount(daily.blob,recovery.blob);
  // Require both genuinely generated private keys to work on this deployment before migration.
  for(const k of [daily,recovery]) {
    const challenge=e.randomBytes(32);
    if(!await verifier.verify(k.blob,challenge,k.sign(challenge))) throw Error('Key enrollment failed');
  }
  return {account,daily,recovery,generate,gas};
}
module.exports={build,infrastructure,compile};
