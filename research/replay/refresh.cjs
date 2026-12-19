'use strict';
// Package only the public fields displayed by the offline viewer.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const source = fs.readFileSync(path.join(__dirname, '../pq-10/results/workflow.json'));
const digest = require('node:crypto').createHash('sha256').update(source).digest('hex');
assert.equal(digest, 'd06ea06cc8cdd5605f6aa92809e74d5ec13b857b25fd070f10b35b203d11483e');
const {transcript} = JSON.parse(source);
const cases = ['2', '5', '3', '4', '1'].map(id => {
  const rows = transcript.filter(row => row.id === id);
  const {kind, request, digest} = rows[0];
  const {amount, recipient, asset, nonce, fee} = request;
  const steps = rows.map(row => {
    assert.equal(row.digest, digest);
    assert.deepEqual(row.request, request);
    const {state, signers, hash, outcome} = row;
    return {state, signers, hash, outcome};
  });
  return {id, kind, amount, recipient, asset, nonce, fee, digest, steps};
});
assert.equal(cases.flatMap(c => c.steps).length, transcript.length);
const file = path.join(__dirname, 'Phil-Replay.html');
const html = fs.readFileSync(file, 'utf8');
const marker = /<!-- records -->[^]*?<!-- end records -->/;
assert(marker.test(html));
const data = JSON.stringify(cases).replace(/</g,'\\u003c');
const updated = html.replace(marker, () =>
  '<!-- records --><script type="application/json" id="records">'+data+'</script><!-- end records -->');
if (process.argv.includes('--check')) assert(updated === html, 'Refresh the embedded records');
else fs.writeFileSync(file, updated);
console.log(cases.length, 'operations,', transcript.length, 'recorded steps');
