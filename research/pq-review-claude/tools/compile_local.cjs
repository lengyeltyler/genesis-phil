// Minimal solc driver: loads soljson.js directly (same compiler binary as the pinned
// solc 0.8.28 package) with the exact settings used by research/pq-03/run.cjs.
// usage: node compile_local.cjs <soljson.js> <out.json> name=path [name=path ...]
const fs = require('node:fs');
const [soljsonPath, outPath, ...pairs] = process.argv.slice(2);
const soljson = require(soljsonPath);
const version = soljson.cwrap('solidity_version', 'string', [])();
const compile = soljson.cwrap('solidity_compile', 'string', ['string', 'number', 'number']);
const sources = {};
for (const p of pairs) { const i = p.indexOf('='); sources[p.slice(0, i)] = { content: fs.readFileSync(p.slice(i + 1), 'utf8') }; }
const settings = { viaIR: true, optimizer: { enabled: true, runs: 200 }, evmVersion: 'cancun',
  outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object', 'evm.methodIdentifiers'] } } };
const out = JSON.parse(compile(JSON.stringify({ language: 'Solidity', sources, settings }), 0, 0));
const errs = (out.errors || []).filter(e => e.severity === 'error');
if (errs.length) { console.error(errs.map(e => e.formattedMessage).join('\n')); process.exit(1); }
const build = { solc: version, settings, contracts: {} };
for (const [file, cs] of Object.entries(out.contracts || {})) for (const [name, c] of Object.entries(cs))
  build.contracts[name] = { file, abi: c.abi, methods: c.evm.methodIdentifiers, initcode: c.evm.bytecode.object, runtime: c.evm.deployedBytecode.object };
fs.writeFileSync(outPath, JSON.stringify(build));
console.log('solc', version);
for (const [n, c] of Object.entries(build.contracts)) console.log(' ', n, c.runtime.length / 2, 'runtime bytes');
const warn = (out.errors || []).filter(e => e.severity !== 'error');
if (warn.length) console.log('warnings:', warn.map(e => e.message).join(' | '));
