'use strict';
// Test harness only. No caller-selected paths. The reader accepts only handles
// issued here, with every directory pinned before fixture files are populated.
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const issued=new WeakMap();
const namespaces=['','source','authority','store','source/pq18-journal-registry',
  'source/pq18-journal-snapshots'];
function createDisposable() {
  const root=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'phil-inventory-'));
  const pins=namespaces.map(name=>{
    const directory=path.join(root,name);
    if (name) fs.mkdirSync(directory,{mode:0o700});
    const {dev,ino}=fs.lstatSync(directory,{bigint:true});
    return Object.freeze({name,directory,dev,ino});
  });
  const handle=Object.freeze({root});
  issued.set(handle,Object.freeze(pins));
  return handle;
}
function pinsFor(handle) { return issued.get(handle); }
module.exports=Object.freeze({createDisposable,pinsFor});
