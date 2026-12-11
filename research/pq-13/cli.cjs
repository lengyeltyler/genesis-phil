const {connect}=require('../pq-12/client.cjs'),readline=require('node:readline/promises');
const HELP='unlock; lock; prepare eth|token|revoke; review ID; sign ID 0|2; submit ID; check ID; retry ID; list; exit';
async function main(){
 if(process.argv.includes('--help')){console.log('node cli.cjs /absolute/session/connection.json\n'+HELP);return;}
 if(!process.stdin.isTTY)throw new Error('Interactive terminal required');
 const client=connect(process.argv[2]);console.log(JSON.stringify(await client.call('info'),null,2));
 console.log('Resumed the existing coordinator. Unlock is required after service restart. Exiting leaves the coordinator and separate chain running.\nBoth test signers remain on the same host. No Ethereum finality or privacy.\n'+HELP);
 let rl=readline.createInterface({input:process.stdin,output:process.stdout}),show=x=>console.log(JSON.stringify(x,null,2));
 try{while(true){const [action,id,slot]= (await rl.question('Phil> ')).trim().split(/\s+/);try{
  if(action==='exit')break;
  if(action==='unlock'){rl.close();const password=await require('./secret.cjs').askSecret('Lab unlock password: ');rl=readline.createInterface({input:process.stdin,output:process.stdout});show(await client.call('unlock',{password}));continue;}
  if(action==='lock'){show(await client.call('lock'));continue;}
  if(action==='list'){show(await client.call('list'));continue;}
  if(action==='prepare'){show(await client.call('prepare',{kind:id}));continue;}
  if(['review','check'].includes(action)){show(await client.call(action,{id}));continue;}
  if(action==='sign'){const r=await client.call('review',{id});console.log(r.display);const approval=await rl.question('Signer '+slot+': type APPROVE '+r.digest+': ');show(await client.call('sign',{id,slot:Number(slot),approval}));continue;}
  if(action==='submit'){const r=(await client.call('list')).find(x=>x.id===id);if(!r)throw new Error('unknown request');show(r);show(await client.call('submit',{id,approval:await rl.question('Type SUBMIT '+id+': ')}));continue;}
  if(action==='retry'){const r=(await client.call('list')).find(x=>x.id===id);if(!r?.hash)throw new Error('no transaction');show(r);show(await client.call('retry',{id,approval:await rl.question('Type REBROADCAST '+r.hash+': ')}));continue;}
  console.log(HELP);
 }catch(err){console.error('Action refused: '+err.message);}}
 }finally{rl.close();}
}
main().catch(err=>{console.error(err.message);process.exitCode=1;});
