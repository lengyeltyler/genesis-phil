'use strict';
// Fixed one-operation inventory. A new layout is returned for each observation.
const B = require('./exact-bytes.cjs');
const E = require('./journal-v3-envelope.cjs');
const locks = ['source/recovery.guard','source/service.lock','store/recovery.guard','store/journal.lock'];
Object.freeze(locks);
function layout(op) {
  if (typeof op!=='string' || !/^[1-9][0-9]{0,4}$/.test(op) || Number(op)>10000) throw Error('operation');
  const registry='source/pq18-journal-registry/'+op+'.json';
  const exported='source/pq18-journal-snapshots/'+op+'.json';
  const limits = new Map([
    ['source/metadata.json',B.MAX_BYTES],['source/pq18-plan-authority.json',4096],
    ['authority/metadata.json',4096],[registry,4096],[exported,B.MAX_BYTES],
    ['store/metadata.json',4096],['store/transaction.staging',E.STAGE_BYTES],
    ['store/record.json',B.MAX_BYTES],['store/record.json.staging',B.MAX_BYTES],
    ...locks.map(name=>[name,4096])
  ]);
  const optional = new Set([exported,'store/record.json','store/record.json.staging']);
  return {registry,exported,limits,optional};
}
module.exports=Object.freeze({layout,locks});
