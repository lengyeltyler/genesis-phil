# Review 32 — custody across joint process loss and Ethereum alignment

Use a fresh disposable clone of lengyeltyler/genesis-phil on research/pq18-recovery-progress. Record remote and clone HEADs. Leave the old Mac checkout and all prior reviews intact. No real keys, wallets, network RPC, deployment, migration, execution, commits or pushes. Only temporary research fixtures and local EDR.

Read REVIEW31-RESPONSE.md, RELAY-LEDGER.md, PQAI-ALIGNMENT.md and ../TESTNET-MVP.md. Check results/current-revision-review.sha256 from pq-18, pq-18/results/source-sha256.json from research and all 30 baseline pins. Check all 220 review-31 hashes at dcd2fe4aedbc7ec07dc91fda2e194be8886c6374 relative to research/pq-18 and preserve the five originals. Compare code and workflow against 01f57430b4bf6c5a141ee04e58ebd827b511969a.

1. Run node research/pq-18/relay-custodian-tests.cjs from the clone root even without packages. It needs Node built-ins only. Separate its 15 synthetic checks from the four previously runnable suites and EDR. Try a locked native install once if available. No copying platform dependencies. If available run all 21 suites and the three fresh groups in RELAY-LEDGER.md. Otherwise report the limitation once and use the offline check below. Distinguish CI, artifact verification and your own runs.
2. Trace the signed chain, startup and zero checkpoint, permit binding, readback, freshness challenge, countersignature and key-loss event. Independently test truncated or substituted events and replayed attestations. Check each joint SIGKILL cut, restored history, provisional reply and preservation of uncertainty. Compare the one-reservation writer with the original ledger. Identify what the driver and surviving custodian can still forge or forget.
3. Check the explicit coverage refusal and all real assembler decisions including inclusion. Distinguish synthetic false flags and the 14 fake clear-pool checks. Confirm no authority reaches runtime and inspect suite names and labels.
4. Check the dated Ethereum sources and both parameter sets. Challenge the compatibility matrix, security assumptions, account continuity and unaggregated cost gates. Keep draft behavior separate from deployed support.

Save findings, actual reruns, probes and hashes under ../pq-review-claude-32/. Recommend one bounded A3 step. Keep all production, execution and physical gates open.

## Offline comparison from repository root

This uses Node built-ins only. It checks consistency of the recorded outputs. It cannot attest to the CI runner or replace an independent run.

```sh
node <<'JS'
const assert=require('node:assert/strict');
const read=name=>require('./research/pq-18/results/'+name+'.json');
const ci=read('linux-edr-comparison'), local=read('linux-local-node'), relay=read('linux-relay');
assert.deepEqual(relay,read('relay-tests'));
const a3=read('linux-a3');
assert.deepEqual(a3,read('relay-a3-tests'));
const data=[local.checks,local.traces.map(({head,...t})=>t),local.matrix.map(({head,...m})=>m),relay.checks,relay.traces,a3.checks];
const hash=require('node:crypto').createHash('sha256').update(JSON.stringify(data)).digest('hex');
assert.deepEqual(ci.comparison,read('linux-runner'));
assert.equal(hash,ci.comparison.normalizedSha256);
const mac=read('local-node-tests');
const other=[mac.checks,mac.traces.map(({head,...t})=>t),mac.matrix.map(({head,...m})=>m),relay.checks,relay.traces,a3.checks];
assert.deepEqual(other,data);
assert.equal(hash,read('edr-comparison').normalizedSha256);
assert.deepEqual(ci.processPairs,[1,2,3].map(i=>[i,local.passed,relay.passed,a3.passed,hash].join(' ')));
for(const [suite,n] of Object.entries(ci.otherSuites)) assert.equal(read(suite).passed,n);
console.log(hash,Object.keys(ci.otherSuites).length,'other suites');
JS
```
