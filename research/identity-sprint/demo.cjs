const assert = require('node:assert/strict');
const fs = require('node:fs');
const hardhat = require('hardhat');
const solc = require('solc');
const e = require('ethers');
const { keyHash, keyPair, relyingParty } = require('./identity.cjs');
const config = require('../../desktop/apps/philcore-desktop/production/candidate-public-config.json');
const fork = Boolean(process.env.PHIL_ARCHIVE_RPC);
const auth = '(bytes32,bytes32,bytes32,uint256,uint64,uint48,uint48,uint256)';
const op = '(address sender,uint256 nonce,bytes initCode,bytes callData,bytes32 accountGasLimits,uint256 preVerificationGas,bytes32 gasFees,bytes paymasterAndData,bytes signature)';
const pack = (high, low) => e.concat([e.toBeHex(high,16), e.toBeHex(low,16)]);
const randomId = () => e.hexlify(e.randomBytes(32));

async function main() {
  assert.equal(hardhat.network.name, 'hardhat');
  const provider = new e.BrowserProvider(hardhat.network.provider, undefined, {cacheTimeout:-1});
  const runner = await provider.getSigner();
  const wallet = e.Wallet.createRandom(), recoveryV1 = e.Wallet.createRandom(), recovery = recoveryV1.address;
  const compile = JSON.parse(solc.compile(JSON.stringify({language:'Solidity',
    sources:{'Sprint.sol':{content:fs.readFileSync(require.resolve('./Sprint.sol'),'utf8')}},
    settings:{outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}}})));
  const errors = (compile.errors || []).filter(item => item.severity === 'error');
  assert.deepEqual(errors, []);
  async function deploy(name, ...args) {
    const c = compile.contracts['Sprint.sol'][name];
    return (await new e.ContractFactory(c.abi,c.evm.bytecode.object,runner).deploy(...args)).waitForDeployment();
  }
  let epAddress, nftAddress, v1Address, choice = 1n;
  const identity = randomId();
  if (fork) {
    for (const field of ['entryPoint','factory','genesis']) {
      assert.equal(e.keccak256(await provider.getCode(config[field])), config[field+'CodeHash'], field);
    }
    console.log('Pinned fork', process.env.PHIL_FORK_BLOCK,
      (await provider.getBlock(Number(process.env.PHIL_FORK_BLOCK))).hash);
    if (Number(process.env.PHIL_FORK_BLOCK) === 26100000) {
      assert.equal((await provider.getBlock(26100000)).hash,
        '0xe7f9bf3e98a74120aa4f4bea7cfebb81f0328536ae2e95ca8a226ebe70be6de2');
    }
    epAddress = config.entryPoint; nftAddress = config.genesis;
    const factory = new e.Contract(config.factory,[
      'function getAddress(address,address,bytes32,uint8) view returns(address)',
      'function createAccount(address,address,bytes32,uint8) returns(address)',
      'function isGenesisAccount(address) view returns(bool)'],runner);
    const params = [wallet.address,recovery,identity,1];
    v1Address = await factory.getFunction('getAddress')(...params);
    await (await factory.createAccount(...params)).wait();
    assert(await factory.isGenesisAccount(v1Address));
  } else {
    epAddress = await (await deploy('FixtureEntryPoint')).getAddress();
    nftAddress = await (await deploy('FixtureNFT')).getAddress();
    const factory = new e.ContractFactory([
      'constructor(address,address,bytes32,address,address,bytes32,uint8,uint256,uint256)'
    ],config.accountCreationCode,runner);
    const v1 = await factory.deploy(epAddress,nftAddress,e.keccak256(await provider.getCode(nftAddress)),
      wallet.address,recovery,identity,1,1,config.feeCeilingWei);
    v1Address = await (await v1.waitForDeployment()).getAddress();
  }
  const ep = new e.Contract(epAddress,['function getNonce(address,uint192) view returns(uint256)',
    'function depositTo(address) payable','function balanceOf(address) view returns(uint256)',
    'function getUserOpHash('+op+') view returns(bytes32)','function handleOps('+op+'[],address)'],runner);
  const v1 = new e.Contract(v1Address,['function authorityEpoch() view returns(uint64)',
    'function mintPhil('+auth+',uint256)','function transferPhil('+auth+',uint256,address)'],runner);
  const nft = new e.Contract(nftAddress,['function totalMinted() view returns(uint256)',
    'function ownerOf(uint256) view returns(address)','function tokenURI(uint256) view returns(string)',
    'function render(uint256) view returns(string)','function isMintable(uint256) view returns(bool)',
    'function catalogHash() view returns(bytes32)'],runner);
  if (fork) {
    assert.equal(await nft.catalogHash(),config.catalogCommitment);
    // The verified renderer constructor creates its internal names contract first.
    const names = new e.Contract(e.getCreateAddress({from:nftAddress,nonce:1}),['function isNameAvailable(uint256) view returns(bool)'],runner);
    let recipe = 1n, name = 1n;
    while (recipe <= 369n && !await nft.isMintable(recipe)) recipe++;
    assert(recipe <= 369n,'No available Genesis recipe at this block');
    while (name <= 369n && !await names.isNameAvailable(name)) name++;
    assert(name <= 369n,'No available name in first 369 at this block');
    // PhilGenesisRecipes.SUPPLY encodes the art/name pair; 369 is the edition cap.
    const recipeSupply = 184006939282890426154041324134400000n;
    choice = (name-1n)*recipeSupply + recipe;
  }
  await (await runner.sendTransaction({to:v1Address,value:e.parseEther('0.02')})).wait();
  await (await ep.depositTo(v1Address,{value:e.parseEther('0.08')})).wait();
  async function perform(method, args) {
    const nonce = await ep.getNonce(v1Address,0);
    const timestamp = (await provider.getBlock('latest')).timestamp;
    const presentation = e.keccak256(e.AbiCoder.defaultAbiCoder().encode(
      ['string','address','uint256','bytes'],[method,v1Address,nonce,e.toUtf8Bytes(JSON.stringify(args.map(String)))]));
    const a = [randomId(),randomId(),presentation,nonce,await v1.authorityEpoch(),timestamp-1,timestamp+3600,config.feeCeilingWei];
    const operation = {sender:v1Address,nonce,initCode:'0x',callData:v1.interface.encodeFunctionData(method,[a,...args]),
      accountGasLimits:pack(400000n,2500000n),preVerificationGas:70000n,gasFees:pack(1000000n,3000000000n),
      paymasterAndData:'0x',signature:'0x'};
    operation.signature = await wallet.signMessage(e.getBytes(await ep.getUserOpHash(operation)));
    await (await ep.handleOps([operation],await runner.getAddress(),{gasLimit:6500000})).wait();
  }
  const token = await nft.totalMinted();
  await perform('mintPhil',[choice]);
  assert.equal(await nft.ownerOf(token),v1Address);
  if (process.env.PHIL_MOBILE === '1') {
    return require('./mobile/server.cjs').start({runner,nft,v1Address,token,perform});
  }
  if (process.env.PHIL_CUSTODY === '1') {
    return require('./custody/exercise.cjs').exercise({runner,nft,v1Address,token,perform,ownerV1:wallet,recoveryV1});
  }
  const key = keyPair(), next = keyPair();
  const receiver = await deploy('SprintReceiver',nftAddress,keyHash(key.publicKey));
  const account = await receiver.getAddress();
  const metadata = await nft.tokenURI(token), art = fork && await nft.render(token);
  const balances = async () => ({wallet:String(await provider.getBalance(v1Address)),
    entryPointDeposit:String(await ep.balanceOf(v1Address))});
  const before = await balances();
  await perform('transferPhil',[token,account]);
  assert.equal(await nft.ownerOf(token),account);
  assert.equal(await nft.tokenURI(token),metadata);
  if (fork) assert.equal(await nft.render(token),art);
  const after = await balances();
  assert.equal(after.wallet,before.wallet); assert(BigInt(after.entryPointDeposit)>0n);
  console.log(fork?'ARCHIVE FORK':'OFFLINE FIXTURES', 'V1 transfer verified', {token:String(token),before,after});
  const origin = 'http://127.0.0.1:8787';
  let clock = Date.now();
  const options = {origin,chainId:1,account,collection:nftAddress,token,rootHash:await receiver.initialKey(),
    publicKey:key.publicKey,now:()=>clock};
  const site = relyingParty(options);
  async function login(challenge, signingKey) {
    return await nft.ownerOf(token) === account &&
      site.finish('signin',challenge.nonce,signingKey.sign(challenge.message));
  }
  const first = site.issue('signin');
  assert(await login(first,key)); assert.equal(await login(first,key),false);
  const foreign = relyingParty({...options,origin:'https://other.invalid'}).issue('signin');
  const local = site.issue('signin');
  assert.equal(site.finish('signin',local.nonce,key.sign(foreign.message)),false);
  const stale = site.issue('signin'); clock += 61000;
  assert.equal(await login(stale,key),false);
  const pending = site.issue('signin'), rotation = site.issue('rotate',next.publicKey);
  assert.equal(site.finish('rotate',rotation.nonce,key.sign(rotation.message),key.sign(rotation.message)),false);
  assert(site.finish('rotate',rotation.nonce,key.sign(rotation.message),next.sign(rotation.message)));
  assert.equal(await login(pending,key),false);
  const fresh = site.issue('signin');
  assert.equal(await login(fresh,key),false); assert(await login(fresh,next));
  const { createSite, listen } = require('./site.cjs');
  const handler = createSite(options, id => nft.ownerOf(id));
  const serve = process.env.PHIL_SERVE === '1';
  const server = serve ? await listen(handler,origin) : null;
  const send = request => server ? fetch(request) : handler(request);
  async function post(path, body) {
    return send(new Request(origin+path, {method:'POST', headers:{'content-type':'application/json'},
      body:JSON.stringify(body)}));
  }
  assert.match(await (await send(new Request(origin))).text(),/Sign in with Phil/);
  const wire = await (await post('/challenge',{action:'signin'})).json();
  const signature = key.sign(Buffer.from(wire.message,'base64')).toString('base64');
  const proof = {action:'signin',nonce:wire.nonce,signature};
  assert.equal((await post('/verify',proof)).status,200);
  assert.equal((await post('/verify',proof)).status,401);
  const rotate = await (await post('/challenge',{action:'rotate',nextKey:next.publicKey.toString('base64')})).json();
  const transition = Buffer.from(rotate.message,'base64');
  assert.equal((await post('/verify',{action:'rotate',nonce:rotate.nonce,
    signature:key.sign(transition).toString('base64'),nextSignature:next.sign(transition).toString('base64')})).status,200);
  const rotated = await (await post('/challenge',{action:'signin'})).json();
  const rotatedProof = k => ({action:'signin',nonce:rotated.nonce,
    signature:k.sign(Buffer.from(rotated.message,'base64')).toString('base64')});
  assert.equal((await post('/verify',rotatedProof(key))).status,401);
  assert.equal((await post('/verify',rotatedProof(next))).status,200);
  // An independent verifier must re-check ownership at presentation time.
  const noOwner = createSite(options,async () => e.ZeroAddress);
  const request = (path,body) => new Request(origin+path,{method:'POST',body:JSON.stringify(body)});
  const denied = await (await noOwner(request('/challenge',{action:'signin'}))).json();
  assert.equal((await noOwner(request('/verify',{action:'signin',nonce:denied.nonce,
    signature:key.sign(Buffer.from(denied.message,'base64')).toString('base64')}))).status,401);
  if (serve) {
    console.log('Open '+origin+' and paste each base64 challenge below to sign with this disposable demo key.');
    const terminal = require('node:readline').createInterface({input:process.stdin,output:process.stdout});
    terminal.on('line', line => {
      try {
        const message=Buffer.from(line.trim(),'base64'), fields=JSON.parse(message);
        if (fields[0]!=='phil/research/v1' || fields[1]!==origin || fields[3]!==account || fields[7]!=='signin') {
          throw new Error('Unexpected challenge');
        }
        console.log(next.sign(message).toString('base64'));
      } catch {console.log('Paste a sign-in challenge issued by this demo.');}
    });
    terminal.on('close',()=>server.close());
  }
  console.log('ML-DSA-44 sign-in, replay, foreign challenge, expiry, two-key rotation, stale challenge and retired-key checks passed.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
