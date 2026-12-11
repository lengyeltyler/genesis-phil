// Interactive rehearsal only. No external endpoints, imports, exports or real funds.
const path=require('node:path');
process.chdir(path.join(__dirname,'../pq-01'));
const readline=require('node:readline/promises'),{openLab}=require('./workflow.cjs');
const HELP='Commands: prepare eth|token|revoke; review ID; sign ID 0|2; submit ID; check ID; retry ID; list; help; exit';
function show(op){console.log(JSON.stringify(op,null,2));}
async function main(){
 if(process.argv.includes('--help')){console.log('Phil PQ-11 disposable local rehearsal\n'+HELP);return;}
 if(!process.stdin.isTTY)throw new Error('Interactive terminal required. Automated evidence: node ../pq-11/run.cjs');
 console.log('Phil PQ-11 — disposable local rehearsal. Starting local chain...');
 const lab=await openLab(),rl=readline.createInterface({input:process.stdin,output:process.stdout});
 console.log('All keys, accounts, tokens and ETH are disposable test fixtures. Both signers run on this computer.\nCheckpoint publisher is trusted. Confirmed means this local chain only. Closing destroys the lab signer stores and stops this in-process chain. Submission journals remain on disk; they contain broadcast-capable signed transactions, not private keys. Recovery requires the same surviving chain.\n'+HELP);show(lab.info());
 try{while(true){const line=await rl.question('Phil lab> '),[cmd,...args]=line.trim().split(/\s+/);try{
  if(cmd==='exit')break;
  if(cmd==='help'){console.log(HELP);continue;}
  if(cmd==='list'){show(lab.list());continue;}
  if(cmd==='prepare'&&args.length===1){show(await lab.prepare(args[0]));continue;}
  if(cmd==='review'&&args.length===1){const op=await lab.review(args[0]);console.log(op.display);show(op);continue;}
  if(cmd==='sign'&&args.length===2){show(await lab.sign(args[0],Number(args[1]),async(display,digest)=>{console.log(display);return rl.question('Signer '+args[1]+': type APPROVE '+digest+' to sign this exact request: ');}));continue;}
  if(cmd==='submit'&&args.length===1){const op=lab.list().find(x=>x.id===args[0]);if(!op)throw new Error('unknown operation');show(op);if(await rl.question('Type SUBMIT '+op.id+' to broadcast to the disposable chain: ')!=='SUBMIT '+op.id)throw new Error('submission cancelled');show(await lab.submit(op.id));continue;}
  if(cmd==='retry'&&args.length===1){const op=lab.list().find(x=>x.id===args[0]);if(!op?.hash)throw new Error('no submitted transaction');show(op);show(await lab.rebroadcast(op.id,await rl.question('Type REBROADCAST '+op.hash+' to resend only these exact bytes: ')));continue;}
  if(cmd==='check'&&args.length===1){show(await lab.reconcile(args[0]));continue;}
  console.log(HELP);
 }catch(err){console.error('Action refused: '+err.message);}}
 }finally{rl.close();await lab.close();}
}
main().catch(err=>{console.error(err.message);process.exitCode=1;});
