# Review 29 — evidence from nonce zero

Use a fresh disposable clone of lengyeltyler/genesis-phil on research/pq18-recovery-progress. Record branch and clone HEADs. The older Mac copy at 68533db is stale. Preserve original review files and results. No public RPC, real wallet, deployment, signing integration or transaction bridge. Only disposable in-process EDR test driver traffic is in scope.

Read REVIEW28-RESPONSE.md, RELAY-LEDGER.md and ../TESTNET-MVP.md. Verify results/current-revision-review.sha256 from pq-18, results/source-sha256.json from research and the 30 baseline pins. Compare the 194 review-28 entries against 9dc84bfb2f350af067a8af37b748786aa9229d58. Preserve all five files. Confirm no runtime imports or changes to the collector, decision implementation, assembler or frozen reader.

1. Compare this checkout's code and workflow with Linux-tested commit 162be2e7fa38fbf30892061ce566edccdadacbe5. Check results/linux-edr-comparison.json and results/linux-relay.json offline. Compare with Mac results and recompute the normalized digest following edr-compare.cjs. Separate CI evidence from independent execution. If package downloads are unavailable, record that once and continue offline.
2. Verify header field order, transaction serialization, receipt index and trie encoding, head and anchor state roots, proof coverage, receipt provenance and refusal on unsupported forms. Check signal forwarding and the remaining native cancellation limit.
3. Review the new relay-lab closure separately from the low-level nonce-3 controls. Trace reservation, signing, persistence and release. Review clean reopen, abandoned locks, failure after reservation and whole-tree restoration. Identify where the remembered tip expires and what an external witness must guarantee.
4. Check the four consecutive consumptions, control and spend drift, synthetic intent decisions and orphan wait. Confirm no result can authorize action. Distinguish injected responses, simulated enrollment and fabricated ready-flow checks.
5. Where dependencies permit, run the 19 suites in a disposable checkout and follow RELAY-LEDGER.md for three EDR process pairs. Record actual counts, skips, platform and any limits. Never count repetitions as extra cases.

Save hashes, findings and one bounded next A3 recommendation in ../pq-review-claude-29/REVIEW.md. Prioritize authenticated enrollment and independent restart evidence. Keep adoption, execution and physical gates open.

## Offline comparison from repository root

This uses Node built-ins only. It checks consistency of the recorded outputs. It cannot attest to the CI runner or replace an independent run.

```sh
node <<'JS'
const assert=require('node:assert/strict');
const read=name=>require('./research/pq-18/results/'+name+'.json');
const ci=read('linux-edr-comparison'), local=read('local-node-tests'), relay=read('linux-relay');
assert.deepEqual(relay,read('relay-tests'));
const data=[local.checks,local.traces.map(({head,...t})=>t),local.matrix.map(({head,...m})=>m),relay.checks,relay.traces];
const hash=require('node:crypto').createHash('sha256').update(JSON.stringify(data)).digest('hex');
assert.equal(hash,ci.comparison.normalizedSha256);
assert.equal(hash,read('edr-comparison').normalizedSha256);
assert.deepEqual(ci.processPairs,[1,2,3].map(i=>[i,local.passed,relay.passed,hash].join(' ')));
for(const [suite,n] of Object.entries(ci.otherSuites)) assert.equal(read(suite).passed,n);
console.log(hash,Object.keys(ci.otherSuites).length,'other suites');
JS
```
