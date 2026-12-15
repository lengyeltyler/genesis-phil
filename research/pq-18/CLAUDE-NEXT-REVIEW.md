# Review 30 — contract enrollment and supervised writer restart

Use a fresh disposable clone of lengyeltyler/genesis-phil on research/pq18-recovery-progress. Record branch and clone HEADs. The Mac checkout at 68533db is stale. Preserve originals. Only disposable in-process EDR traffic and test keys are in scope. No public RPC, wallet access, public deployment or transaction bridge.

Read REVIEW29-RESPONSE.md, RELAY-LEDGER.md and ../TESTNET-MVP.md. Check results/current-revision-review.sha256 from pq-18, results/source-sha256.json from research and the 30 baseline pins. Verify the 204 review-29 entries against 58f95076dadaaaa9b98fc5e635c1e6e0b2d22a36. Preserve all three review files. Compare code and workflow with d06ea35463758c54938c2dc97bda4846c64dbc10. Confirm isolation and unchanged decision, assembler and frozen reader. The collector changed to retain a private enrollment digest.

1. If locked native dependencies are available, run all 20 suites in a disposable copy and the three process groups in RELAY-LEDGER.md. Record actual independent counts and platform. If package installs are unavailable, record once and use the offline check below. CI results and uploaded artifacts are separate from your own execution. The four downloaded JSON files in results are renamed byte-for-byte copies. linux-runner is runner-comparison, linux-relay is relay-tests, linux-a3 is relay-a3-tests and linux-local-node is local-node-tests. The Linux summary gives the archive digest, run and job.
2. Trace the constructor and bytecode, storage layout, all ten proved slots and account nonce. Compare the private collector digest to independently derived values. Check the actual two-of-three invalidation and revocation calls, trie verification, rewind and blocked outcomes. Distinguish this driver from dummy enrollment controls. Identify remaining trust in the deployer, supplied layout and local headers.
3. Review relay-restart.cjs and the low-level ledger. Check signed checkpoints, stale advances, exclusive writes and distinct writer lifetimes. Confirm commit-before-advance blocks and a witnessed reservation stays unresolved. Verify sticky locks are only moved by the disposable supervisor after child exit. Distinguish writer death, witness death and simultaneous rollback. Check how much trust remains in the callback, bootstrap, pipe and witness key.
4. Check nonzero reservation floor, empty-row error handling, native cancellation limits and the count-only comparison of seventeen suites. No recommendation may authorize action.

Record findings, hashes and rerun counts in ../pq-review-claude-30/REVIEW.md. Recommend one bounded A3 step for independent bootstrap and loss of the witness. Keep adoption, execution and physical gates open.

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
