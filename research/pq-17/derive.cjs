// PQ-17 derivation: the ONLY differences between PQ-17 copies and their PQ-16/PQ-11 sources.
// `node research/pq-17/derive.cjs`          verify committed copies equal the derivation (exit 1 if not)
// `node research/pq-17/derive.cjs --write`  regenerate copies (used once by the author)
// Every rule must match exactly once in its source, so a changed source fails loudly.
'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const R = path.join(__dirname, '..');
const rules = {
  'journal.cjs': ['pq-11/journal.cjs', [
    ["assert=require('node:assert/strict');", "assert=require('node:assert/strict'),L=require('./lock.cjs');"],
    ["lock=fs.openSync(file+'.lock','wx',0o600);", "lock=L.acquire(file+'.lock','journal-write');"],
    ["if(lock!==undefined){fs.closeSync(lock);fs.unlinkSync(file+'.lock');}", "if(lock!==undefined)L.release(lock);"],
    ["async function action(file,fn){let fd;try{fd=fs.openSync(file+'.action-lock','wx',0o600);fs.writeFileSync(fd,JSON.stringify({pid:process.pid,created:new Date().toISOString()}));fs.fsyncSync(fd);return await fn();}finally{if(fd!==undefined){fs.closeSync(fd);fs.unlinkSync(file+'.action-lock');}}}",
     "async function action(file,fn){return L.withLock(file+'.action-lock','journal-action',()=>fn());}"]]],
  'signer.cjs': ['pq-16/signer.cjs', [
    ["const {review,confirm}=require('./review.cjs');", "const {review,confirm}=require('../pq-16/review.cjs'),L=require('./lock.cjs');"],
    ["const file=paths.state+'.lock';let fd;\n try{fd=fs.openSync(file,'wx',0o600);fs.writeFileSync(fd,String(process.pid));return await fn();}finally{if(fd!==undefined){fs.closeSync(fd);fs.unlinkSync(file);}}}",
     "const file=paths.state+'.lock';\n return L.withLock(file,'signer-state',()=>fn());}"]]],
  'workflow.cjs': ['pq-16/workflow.cjs', [
    ["{review}=require('./review.cjs')", "{review}=require('../pq-16/review.cjs')"],
    ["J=require('../pq-11/journal.cjs')", "J=require('./journal.cjs')"],
    ["D=require('./storage.cjs'),Records=require('./records.cjs')", "D=require('../pq-16/storage.cjs'),Records=require('../pq-16/records.cjs')"]]],
  'server.cjs': ['pq-16/server.cjs', [
    ["D=require('./storage.cjs')", "D=require('../pq-16/storage.cjs')"]]],
  'recovery.cjs': ['pq-16/recovery.cjs', [
    ["D=require('./storage.cjs'),J=require('../pq-11/journal.cjs');", "D=require('../pq-16/storage.cjs'),J=require('./journal.cjs'),L=require('./lock.cjs'),Records=require('../pq-16/records.cjs');"],
    [/^function guarded\(.*$/m, "function guarded(dir,fn){const root=rootOf(dir);L.requirePlacement(root);const g=L.acquire(path.join(root,'recovery.guard'),'recovery-guard');let ok=false,result;try{result=fn(root);ok=true;}finally{try{L.release(g);}catch(e){if(ok)throw e;}}return result;}"],
    [/^function processState\(.*$/m, "// PQ-17: owner liveness comes from lock.cjs identity classification, never a bare PID lookup."],
    [/^function lockInfo\(.*$/m, "function lockInfo(root,file){const bytes=read(root,file),c=L.classifyBytes(bytes);return {file,status:c.status,reason:c.reason,owner:c.owner,hash:hash(bytes)};}"],
    ["if(lock.status!=='stopped')return {schema:'Phil.PQ14.RecoveryPlan.v1',id:null,canQuarantine:false,locks,issues:[{code:'SERVICE_NOT_CONFIRMED_STOPPED',message:'Stop the coordinator before offline recovery. A live or unknown PID cannot be cleared.'}]};",
     "if(!L.isStale(lock.status))return {schema:'Phil.PQ17.RecoveryPlan.v1',id:null,canQuarantine:false,locks,issues:[{code:'SERVICE_NOT_CONFIRMED_STOPPED',status:lock.status,reason:lock.reason,message:'Stop the coordinator before offline recovery. Only an owner proven stopped on this host can be cleared.'}]};"],
    ["assert(files.length<=1000,'too many journal entries');", "assert(files.length<=4*Records.MAX_OPERATIONS+64,'too many journal entries');"],
    [" for(const lock of locks){fingerprints[lock.file]=lock.hash;if(lock.status!=='stopped')issues.push({code:'LOCK_OWNER_NOT_STOPPED',file:lock.file,message:'Lock owner is live, unidentifiable or inaccessible. Automatic clearance is refused.'});}",
     " for(const d of ['','signers/state','journal'])for(const t of L.strayOwnerTemps(path.join(root,d)))locks.push(lockInfo(root,d?d+'/'+t:t));\n for(const lock of locks){fingerprints[lock.file]=lock.hash;if(!L.isStale(lock.status))issues.push({code:L.issueCode(lock.status),file:lock.file,status:lock.status,reason:lock.reason,message:'Lock owner is not proven stopped on this host. Clearance is refused; preserve the file.'});}"],
    ["return {schema:'Phil.PQ14.RecoveryPlan.v1',id,canQuarantine", "return {schema:'Phil.PQ17.RecoveryPlan.v1',id,canQuarantine"],
    ["notice:'Offline consistency checks only. Successful checks do not establish freshness, prevent paired rollback, or prove chain finality.'}",
     "notice:'Offline consistency checks only. Successful checks do not establish freshness, prevent paired rollback, or prove chain finality. Lock liveness assumes the PQ-17 single-host local-filesystem model.'}"],
    [/^function quarantine\([\s\S]*$/m, [
      "function evidenceRoot(root){const archive=path.join(root,'recovery-evidence');if(exists(root,'recovery-evidence')){const st=fs.lstatSync(archive);assert(st.isDirectory()&&!st.isSymbolicLink()&&(st.mode&0o077)===0,'private evidence directory required');}else fs.mkdirSync(archive,{mode:0o700});return archive;}",
      "// Moves only locks/owner temps that the reviewed plan proved stale, under the recovery guard, after an exact-bytes",
      "// re-check. Never signs, broadcasts, repairs, deletes or reconstructs wallet state. Interrupted runs leave a manifest",
      "// without complete.json; re-running inspect produces a fresh plan for whatever remains.",
      "function quarantine(dir,password,expectedId,approval){return guarded(dir,root=>{",
      " const plan=inspectUnlocked(root,password);assert(plan.canQuarantine,'recovery is blocked');assert.equal(plan.id,expectedId,'session changed; review a fresh plan');assert.equal(approval,'QUARANTINE '+expectedId,'exact plan confirmation required');",
      " const dest=fs.mkdtempSync(path.join(evidenceRoot(root),'locks-'));fs.chmodSync(dest,0o700);",
      " D.atomic(path.join(dest,'manifest.json'),{schema:'Phil.PQ17.LockEvidence.v1',plan,startedAt:new Date().toISOString()});const moved=[];",
      " for(const lock of [...plan.locks].sort((a,b)=>(a.file==='service.lock')-(b.file==='service.lock'))){L.moveReviewedStale(path.join(root,lock.file),lock.hash,path.join(dest,lock.file.replaceAll('/','__')));moved.push(lock.file);}",
      " D.atomic(path.join(dest,'complete.json'),{schema:'Phil.PQ17.LockEvidenceComplete.v1',moved});",
      " return {quarantined:moved,evidence:dest,next:'Start the PQ-17 coordinator, unlock, then reconcile. Nothing was signed or broadcast.'};",
      "});}",
      "// A guard left by an interrupted recovery or service start: read-only review, then exact-hash confirmed takeover.",
      "function reviewGuard(dir){const root=rootOf(dir);L.requirePlacement(root);if(!exists(root,'recovery.guard'))return {present:false};const info=lockInfo(root,'recovery.guard');return {present:true,...info,canTakeOver:L.isStale(info.status),approval:'TAKEOVER '+info.hash};}",
      "function takeoverGuard(dir,expectedHash,approval){const root=rootOf(dir);L.requirePlacement(root);assert.equal(approval,'TAKEOVER '+expectedHash,'exact guard confirmation required');const archive=evidenceRoot(root);return {movedTo:L.takeoverStaleGuard(path.join(root,'recovery.guard'),expectedHash,path.join(archive,'guard-takeovers'),path.join(archive,'guards')).dest,next:'Run recovery inspection again; nothing else was changed.'};}",
      "// Release no longer takes the guard: it only removes this process's own exact lock instance (lock.cjs I4).",
      "function acquireService(dir){return guarded(dir,root=>{const h=L.acquire(path.join(root,'service.lock'),'coordinator-service');return ()=>L.release(h);});}",
      "module.exports={inspect,quarantine,acquireService,reviewGuard,takeoverGuard};",
      ""].join('\n')]]],
  'compatibility-tests.cjs': ['pq-16/compatibility-tests.cjs', [
    ["const D=require('./storage.cjs')", "const D=require('../pq-16/storage.cjs')"]]],
  'http-fixture.cjs': ['pq-16/http-fixture.cjs', [
    ["target.includes('/pq-16/')", "target.includes('/pq-17/')"]]],
  'http-tests.cjs': ['pq-16/http-tests.cjs', []],
  'integration.cjs': ['pq-16/integration.cjs', [
    ["D=require('./storage.cjs')", "D=require('../pq-16/storage.cjs'),L=require('./lock.cjs')"],
    ["async function main(){", "// PQ-17: synthetic locks use complete PQ-17 owner records (legacy formats are refused by design).\nconst ownerFor=(pid,lock)=>{const me=L.self();return JSON.stringify({schema:L.SCHEMA,purpose:'integration-fixture',lock,instance:require('node:crypto').randomBytes(16).toString('hex'),platform:me.platform,hostId:me.hostId,bootId:me.bootId,pidNamespace:me.pidNamespace,pid,processStart:pid===process.pid?me.processStart:'exited-test-owner',createdAt:new Date().toISOString()});};\nasync function main(){"],
    ["fs.writeFileSync(signerLock,String(process.pid),{mode:0o600});assert(!R.inspect(dir,password).canQuarantine);checks.push('live signer PID blocks clearance');",
     "fs.writeFileSync(signerLock,ownerFor(process.pid,'0.json.lock'),{mode:0o600});assert(!R.inspect(dir,password).canQuarantine);checks.push('live signer owner instance blocks clearance');"],
    ["checks.push('unidentifiable empty writer lock blocks clearance');", "checks.push('legacy empty writer lock blocks clearance');"],
    ["fs.writeFileSync(actionLock,JSON.stringify({pid:deadPid,created:'test'}),{mode:0o600});fs.writeFileSync(signerLock,String(deadPid),{mode:0o600});",
     "fs.writeFileSync(actionLock,ownerFor(deadPid,'action-lock'),{mode:0o600});fs.writeFileSync(signerLock,ownerFor(deadPid,'0.json.lock'),{mode:0o600});"]]]
};
function apply(src, list) {
  let out = src;
  for (const [from, to] of list) {
    if (from instanceof RegExp) { const m = out.match(new RegExp(from.source, from.flags.replace('g', '') + 'g')); if (!m || m.length !== 1) throw new Error('rule ' + from + ' matched ' + (m ? m.length : 0)); out = out.replace(from, () => to); }
    else { const n = out.split(from).length - 1; if (n !== 1) throw new Error('rule matched ' + n + 'x: ' + from.slice(0, 80)); out = out.split(from).join(to); }
  }
  return out;
}
const write = process.argv.includes('--write'), report = [];
let bad = 0;
for (const [target, [source, list]] of Object.entries(rules)) {
  const src = fs.readFileSync(path.join(R, source), 'utf8');
  const derived = apply(src, list), file = path.join(__dirname, target);
  if (write) fs.writeFileSync(file, derived, { mode: 0o644 });
  const ok = fs.existsSync(file) && fs.readFileSync(file, 'utf8') === derived; if (!ok) bad++;
  report.push({ target, source, rules: list.length, sha256: crypto.createHash('sha256').update(derived).digest('hex'), committedMatches: ok });
}
console.log(JSON.stringify({ derived: report, allMatch: bad === 0 }, null, 2));
if (bad) process.exitCode = 1;
