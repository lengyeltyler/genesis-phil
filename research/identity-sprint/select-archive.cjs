// Select a read-only public endpoint that serves the release bytecode at the pinned block.
const { keccak256 } = require('ethers');
const config = require('../../desktop/apps/philcore-desktop/production/candidate-public-config.json');
const block = '0x'+BigInt(process.env.PHIL_FORK_BLOCK).toString(16);
async function probe(url) {
  const response = await fetch(url, {
    method:'POST', signal:AbortSignal.timeout(8000), headers:{'content-type':'application/json'},
    body:JSON.stringify({jsonrpc:'2.0',id:1,method:'eth_getCode',params:[config.genesis,block]})
  });
  if (!response.ok) throw new Error('HTTP '+response.status);
  const data=await response.json();
  if (data.error) throw new Error(data.error.message);
  if (keccak256(data.result)!==config.genesisCodeHash) throw new Error('Genesis runtime mismatch');
  return url;
}
const candidates=['https://ethereum-rpc.publicnode.com','https://eth.drpc.org','https://eth.llamarpc.com'];
Promise.any(candidates.map(url => probe(url).catch(error => {
  console.error(new URL(url).host+': '+error.message); throw error;
}))).then(url=>console.log(url)).catch(()=>{console.error('No public endpoint supplied the pinned Genesis runtime.');process.exitCode=1;});
