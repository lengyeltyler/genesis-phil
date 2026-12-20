'use strict';
// Package only the public fields displayed by the offline viewer.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const cases = require('./records.cjs');
const file = path.join(__dirname, 'Phil-Replay.html');
const html = fs.readFileSync(file, 'utf8');
const marker = /<!-- records -->[^]*?<!-- end records -->/;
assert(marker.test(html));
const data = JSON.stringify(cases).replace(/</g,'\\u003c');
const updated = html.replace(marker, () =>
  '<!-- records --><script type="application/json" id="records">'+data+'</script><!-- end records -->');
if (process.argv.includes('--check')) assert(updated === html, 'Refresh the embedded records');
else fs.writeFileSync(file, updated);
console.log(cases.length, 'operations,', cases.flatMap(c=>c.steps).length, 'recorded steps');
