'use strict';
// Review 31 disposable probe. Node built-ins only. Synthetic anchor and evidence;
// no chain, no network, no real keys. Usage: TMPDIR=<isolated> node probe <relay-bootstrap.cjs>
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const target=path.resolve(process.argv[2]);
const {enroll,digest}=require(target);
const tmp=fs.realpathSync(os.tmpdir());
const results=[];
const record=(name,ok,detail='')=>{results.push({name,ok:!!ok,detail});console.log(ok?'PASS':'FAIL',name,detail);};
const h=c=>'0x'+c.repeat(64),a=c=>'0x'+c.repeat(40);
const anchor={chain:'31337',genesis:h('1'),account:a('a'),relay:a('b'),block:h('2'),height:'1',floor:'0',root:h('3'),enrollment:'4'.repeat(64)};
const dep=(addr,c)=>({address:addr,codeHash:h(c),tx:h(c+'f'.slice(0,0)),receipt:{contractAddress:addr,status:'0x1',transactionHash:h(c)}});
const evidence={slots:{key0:'0',key1:'1',key2:'2'},account:dep(a('a'),'5'),verifier:dep(a('c'),'6'),token:dep(a('d'),'7')};
// role() with explicit input, bypassing the supervisor's session (same uid, same files).
const raw=(input,pin)=>{const c=spawnSync(process.execPath,[target],{input:JSON.stringify(input)+'\n',timeout:10000,
  env:{...process.env,PHIL_TEST_PIN:JSON.stringify(pin)}});return {status:c.status,signal:c.signal,out:c.stdout.length?JSON.parse(c.stdout):null};};
const dirs=[];
function fresh(){const d=fs.mkdtempSync(path.join(tmp,'phil-witness-'));dirs.push(d);return d;}
try {
  // P1 record-zero derivation matches the ledger header formula independently.
  let d=fresh(),s=enroll(d,anchor,evidence);
  const header=Buffer.from(JSON.stringify({seq:0,previous:null,data:anchor})+'\n');
  const sha=require('node:crypto').createHash('sha256').update(header).digest('hex');
  record('P1 record-zero tip equals sha256 of ledger header bytes',s.read().state.tip===sha);
  // P2 layoutHash is computed from the signed slots inside the same statement.
  record('P2 layoutHash is self-derived from signed slots',s.record.state.layoutHash===digest(s.record.state.slots));
  // P3 authority signs synthetic, never-deployed evidence (no chain reconstruction).
  record('P3 authority signs fabricated deployment evidence',s.record.state.account.tx===h('5'));
  // P4 witness killed AFTER persisting an advance but BEFORE acknowledgement.
  const r0=s.read().state;
  const ex={count:0,hash:digest(s.read()),tip:r0.tip};
  const adv=raw({mode:'advance',record:s.record,dir:d,expected:ex,change:{count:0,previous:r0.tip,next:'9'.repeat(64)}},s.pin);
  record('P4a unauthenticated caller with public pin advances witness',adv.status===0 && adv.out.signed.state.count===1);
  let reason;try{s.read();}catch(e){reason=e.message;}
  record('P4b supervisor then sees forward witness as rollback',reason==='witness_rollback_suspected',reason);
  let again;try{s.read();}catch(e){again=e.message;}
  record('P4c state persists as blocked (no repair route)',again==='witness_rollback_suspected');
  // P5 key loss latch is in supervisor memory only: a new session over the same files does not know.
  d=fresh();s=enroll(d,anchor,evidence);
  fs.renameSync(path.join(d,'lab-key'),path.join(d,'..',path.basename(d)+'-key'));dirs.push(d+'-key');
  try{s.read();}catch(e){reason=e.message;}
  fs.renameSync(d+'-key',path.join(d,'lab-key'));
  let latched;try{s.read();}catch(e){latched=e.message;}
  const reopen=raw({mode:'read',record:s.record,dir:d,expected:{count:0,hash:digest(JSON.parse(fs.readFileSync(path.join(d,'checkpoint-0'))))}},s.pin);
  record('P5a key loss reported witness_lost',reason==='witness_lost');
  record('P5b same session stays latched',latched==='witness_lost');
  record('P5c fresh supervisor with retained pin reads after key returns',reopen.status===0 && !!reopen.out.signed,'latch not durable');
  // P6 supervisor loss: a newcomer with only the files can mint its own pin and accept the witness dir? No:
  // authority key is gone, so a new statement needs a new authority -> new pin -> old checkpoints fail bootstrap id.
  const forged=raw({mode:'authority',anchor,evidence,key:s.record.state.key});
  const adopt=raw({mode:'read',record:forged.out.record,dir:d,expected:{count:0,hash:digest(JSON.parse(fs.readFileSync(path.join(d,'checkpoint-0'))))}},forged.out.pin);
  record('P6a new authority can sign a fresh statement for the same witness key',forged.status===0);
  record('P6b old checkpoints refuse under the new pin',adopt.out&&adopt.out.reason==='witness_rollback_suspected',JSON.stringify(adopt.out&&adopt.out.reason));
  // P7 hard link and symlink substitution rejected.
  d=fresh();s=enroll(d,anchor,evidence);
  fs.linkSync(path.join(d,'checkpoint-0'),path.join(tmp,path.basename(d)+'-link'));dirs.push(path.join(tmp,path.basename(d)+'-link'));
  try{s.read();reason='accepted';}catch(e){reason=e.message;}
  record('P7 extra hard link to checkpoint blocks (nlink)',reason==='witness_rollback_suspected');
} finally {
  for(const d of dirs){ if(path.dirname(d)===tmp && /phil-witness-[A-Za-z0-9]{6}(-key|-link)?$/.test(path.basename(d))) fs.rmSync(d,{recursive:true,force:true}); }
}
fs.writeFileSync(path.join(__dirname,'claude31-bootstrap-probe.json'),JSON.stringify({passed:results.filter(r=>r.ok).length,results},null,2)+'\n');
