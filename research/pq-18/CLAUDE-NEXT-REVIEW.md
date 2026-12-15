# Review 31 — pinned startup, witness loss and negative coverage

Use a fresh disposable clone of lengyeltyler/genesis-phil on research/pq18-recovery-progress. Record remote and clone HEADs. The old Mac copy at 68533db is stale. Preserve the originals. Only disposable local EDR traffic, temporary files and test keys are in scope. No wallet access, external RPC, public deployment, migration or execution bridge.

Read REVIEW30-RESPONSE.md, RELAY-LEDGER.md and ../TESTNET-MVP.md. Check results/current-revision-review.sha256 from pq-18, pq-18/results/source-sha256.json from research and the 30 baseline pins. Verify the 215 review-30 entries against 32fdb93aba0991cb576f9ba3ddd9634a5c82db45. Preserve all three files. Compare code and workflow with 3fe5171c0eb1efd98cfbc6dd2d652085b4ebcd7a. Confirm unchanged collector, assembler, frozen reader and baseline. The decision function gained a negative coverage check.

1. If a native locked install is available, run all 20 suites in a disposable copy. Follow RELAY-LEDGER.md for three process groups. If the permitted host already has a full native npm cache, npm ci --offline with the same options is sufficient. If unavailable, record once, do not copy platform dependencies and use the offline comparison. Keep project CI, artifact integrity and independent execution distinct.
2. Trace relay-bootstrap.cjs from creation through startup, validate the record-zero derivation, enrollment and deployment bindings, and identify the remaining authority, supervisor, key, file and pipe trust. Check the witness SIGKILL boundaries, counter continuity, monotonic acknowledgement, disappearing directories, stale or substituted records and key-loss latch. Distinguish key loss from loss of the complete supervisor.
3. Verify directional mismatch reasons and evidence retention. Examine the unwitnessed-reservation residual when both histories return to the last acknowledged state. Test that only confirmed child exits permit fixture teardown. No runtime reclamation.
4. Review empty-row transport to decide, same-height enrollment equality and supported predecessor waits. Check the refusal of nonzero starting account history and lack of rotation coverage. Confirm no positive decision is created. Compare ordered suite identities and the four direct JSON artifacts. linux-runner maps to runner-comparison, linux-local-node to local-node-tests, linux-relay to relay-tests and linux-a3 to relay-a3-tests.

Record findings, hashes and actual counts in ../pq-review-claude-31/REVIEW.md. Recommend one bounded A3 step for preserving authority and uncertainty across supervisor loss. Keep all adoption, execution and physical gates open.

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
