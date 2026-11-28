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
async function selectArchive() {
  // This archive completed the pinned release rehearsal. Other public providers
  // are fallbacks when the historical state is unavailable.
  const candidates=['https://eth.drpc.org','https://ethereum-rpc.publicnode.com','https://eth.llamarpc.com'];
  for(const url of candidates) {
    try { console.log(await probe(url)); return; }
    catch(error) { console.error(new URL(url).host+': '+error.message); }
  }
  throw Error('No public endpoint supplied the pinned Genesis runtime.');
}
selectArchive().catch(error=>{console.error(error.message);process.exitCode=1;});
